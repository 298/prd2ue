import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { getChromiumLaunchOptions, resolveBrowserTarget } from './resolve-browser.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_DIR = path.resolve(__dirname, '..');
const DIST_HTML = path.join(APP_DIR, 'dist-single', 'index.html');
const REVIEW_NOTES_PATH = path.join(path.dirname(DIST_HTML), 'review-notes.txt');
const EXTRA_OUT_HTML = process.env.UE_OUT_HTML
  ? path.resolve(APP_DIR, process.env.UE_OUT_HTML)
  : null;
const EXTRA_REVIEW_NOTES_PATH = EXTRA_OUT_HTML
  ? path.join(path.dirname(EXTRA_OUT_HTML), 'review-notes.txt')
  : null;
const MAX_HEAD_OFFSET = 500;
const MAX_MANIFEST_BYTES = 46080; // 45 KB

function cleanAriaSnapshot(rawSnap) {
  const lines = rawSnap.split('\n');
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let trimmed = line.trim();
    const indentMatch = line.match(/^(\s*)/);
    const depth = Math.floor((indentMatch?.[1].length ?? 0) / 2);
    const prev = out[out.length - 1] ?? '';

    // 1. 去掉紧跟在 - region "X": 后完全同名的 - heading "X"
    const mRegion = prev.match(/^\s*- region "(.+)":\s*$/);
    const mHeading = trimmed.match(/^- heading "(.+)" \[level=\d+\]$/);
    if (mRegion && mHeading && mRegion[1] === mHeading[1]) {
      continue;
    }

    // 2. 去掉无语义纯结构壳体行与关闭 × 行
    if (/^- (?:generic|list|listitem|paragraph|rowgroup):$/.test(trimmed)) {
      continue;
    }
    if (/^- text:.*×$/.test(trimmed)) {
      continue;
    }

    // 3. 去掉图标辅助 img 与无子控件的重复 table cell/columnheader
    if (/^- img "[a-z-]+"$/.test(trimmed)) {
      continue;
    }
    if (/^- (columnheader|cell) /.test(trimmed) && !trimmed.endsWith(':')) {
      continue;
    }

    // 4. 清洗常见 UI 库按钮图标前缀与中文两字按钮中间空格（如 "取 消" -> "取消"）
    trimmed = trimmed
      .replace(/^(- button ")(?:download|upload|delete|copy|reload|search|plus)\s+([^"]+")/, '$1$2')
      .replace(/^(- button ")([一-龥])\s+([一-龥]")/, '$1$2$3')
      .replace(/^(- button "[^"]+"):\s*$/, '$1');

    // 5. 去掉紧邻重复的 - text 行
    const mText = trimmed.match(/^- text:\s*"?(.+?)"?\s*$/);
    if (mText) {
      let txt = mText[1].trim();
      const mPrevQuoted = prev.match(/"([^"]+)"/);
      if (mPrevQuoted && txt.startsWith(mPrevQuoted[1])) {
        txt = txt.slice(mPrevQuoted[1].length).trim();
        if (!txt) continue;
        trimmed = `- text: ${txt}`;
      }
      const recent = out.slice(-2).join('\n');
      if (recent.includes(`"${txt}"`) || prev.endsWith(`: ${txt}`) || prev.includes(` ${txt}"`)) {
        continue;
      }
    }

    // 6. 压缩 radio/button 后缀重复文字、必填标记与超长静态说明
    let cleanedLine = trimmed
      .replace(/（必填）/g, '*')
      .replace(/^(- (?:radio|button) "[^"]+"(?:\s+\[[^\]]+\])*):\s+.+$/, '$1');
    const mLongText = cleanedLine.match(/^(- text:\s*)(.+)$/);
    if (mLongText && mLongText[2].length > 28) {
      cleanedLine = `${mLongText[1]}${mLongText[2].slice(0, 18)}…`;
    }
    out.push((depth > 0 ? ' ' : '') + cleanedLine);
  }
  return out.join('\n').trim();
}

function stripExistingManifest(html) {
  return html.replace(
    /\n?\s*<!-- UE-AI-MANIFEST:START[\s\S]*?<!-- UE-AI-MANIFEST:END -->/g,
    ''
  );
}

async function main() {
  if (!fs.existsSync(DIST_HTML)) {
    throw new Error(`Missing singlefile build artifact: ${DIST_HTML}`);
  }

  const browserTarget = resolveBrowserTarget();
  const browser = await chromium.launch(getChromiumLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(pathToFileURL(DIST_HTML).toString(), { waitUntil: 'load' });
  await page.waitForTimeout(300);

  const meta = await page.evaluate(() => window.__UE_WIREFLOW_META__);
  if (!meta) {
    throw new Error('window.__UE_WIREFLOW_META__ is missing');
  }

  const nodeManifestMap = new Map();
  const nodeReviewNotesMap = new Map();

  for (const canvas of meta.canvases) {
    await page.getByTestId(`nav-canvas-${canvas.canvasId}`).click();
    await page.waitForTimeout(320);

    const canvasNodes = meta.nodes.filter((n) => n.canvasId === canvas.canvasId);
    for (const nDef of canvasNodes) {
      const nodeLoc = page.getByTestId(`wf-node-${nDef.nodeId}`);
      await nodeLoc.waitFor({ state: 'attached', timeout: 5000 });

      const reviewBlock = await nodeLoc.evaluate((el) => {
        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const readNotes = (noteEl) => {
          const title = norm(noteEl.querySelector('.dev-note-title')?.textContent);
          const liTexts = Array.from(noteEl.querySelectorAll('li'))
            .map((li) => norm(li.textContent))
            .filter(Boolean);
          const bodyTexts = liTexts.length
            ? liTexts
            : [norm((noteEl.textContent || '').replace(title, ''))].filter(Boolean);
          return { title, lines: Array.from(new Set(bodyTexts)) };
        };

        const stateCards = Array.from(el.querySelectorAll('[data-testid="state-unit-card"]')).map(
          (card) => {
            const stateTitle = norm(card.querySelector('.state-hdr-main')?.textContent);
            const condContainer = card.querySelector('[data-testid="state-card-hdr"]');
            const lineEls = condContainer
              ? Array.from(condContainer.querySelectorAll('.state-hdr-cond-line'))
              : [];
            const conditions = lineEls.length
              ? lineEls.map((c) => norm(c.textContent)).filter(Boolean)
              : condContainer
                ? Array.from(condContainer.children)
                    .filter((ch) => !ch.classList.contains('state-hdr-main'))
                    .map((ch) => norm(ch.textContent))
                    .filter(Boolean)
                : [];
            const notes = Array.from(card.querySelectorAll('[data-role="dev-note"]')).map(readNotes);
            return { stateTitle, conditions: Array.from(new Set(conditions)), notes };
          }
        );

        const standaloneNotes = Array.from(el.querySelectorAll('[data-role="dev-note"]'))
          .filter((noteEl) => !noteEl.closest('[data-testid="state-unit-card"]'))
          .map(readNotes);

        return { stateCards, standaloneNotes };
      });
      nodeReviewNotesMap.set(nDef.nodeId, reviewBlock);

      const uiLocs = nodeLoc.locator('[data-role="product-ui"], [data-role="external-ref"]');
      const uiCount = await uiLocs.count();
      const cards = [];

      for (let i = 0; i < uiCount; i++) {
        const cardLoc = uiLocs.nth(i);
        const cardMeta = await cardLoc.evaluate((el) => {
          const role = el.getAttribute('data-role') || 'product-ui';
          const renderMode =
            role === 'external-ref'
              ? 'external-ref'
              : el.getAttribute('data-render-mode') || 'component';

          const stateUnit = el.closest('[data-testid="state-unit-card"]');
          const stateTitle =
            stateUnit?.querySelector('.state-hdr-main')?.textContent?.trim() || null;

          if (renderMode === 'external-ref') {
            return {
              renderMode,
              stateTitle,
              extTitle: el.querySelector('.ext-title')?.textContent?.trim() || '',
              extDesc: el.querySelector('.ext-desc')?.textContent?.trim() || '',
            };
          }

          if (renderMode === 'annotated-screenshot') {
            const img = el.querySelector('img');
            let deltaAnnotations = [];
            let badges = [];
            try {
              deltaAnnotations = JSON.parse(el.getAttribute('data-ue-annotations') || '[]');
            } catch {
              deltaAnnotations = [];
            }
            try {
              badges = JSON.parse(el.getAttribute('data-ue-badges') || '[]');
            } catch {
              badges = [];
            }
            return {
              renderMode,
              stateTitle,
              imageAlt: img?.getAttribute('alt') || '',
              badges,
              deltaAnnotations,
            };
          }

          const sections = Array.from(el.querySelectorAll('section[aria-label]')).map((sec) => {
            const declaredLayout = sec.getAttribute('data-ue-layout') || 'stack';
            const groups = Array.from(sec.querySelectorAll(':scope [role="group"]'));
            let hasActualSideBySide = false;
            const boxes = groups.map((g) => g.getBoundingClientRect());
            for (let a = 0; a < boxes.length; a++) {
              for (let b = a + 1; b < boxes.length; b++) {
                const vertOverlap = boxes[a].top < boxes[b].bottom && boxes[b].top < boxes[a].bottom;
                const horizSep = boxes[a].right <= boxes[b].left + 2 || boxes[b].right <= boxes[a].left + 2;
                if (vertOverlap && horizSep) {
                  hasActualSideBySide = true;
                  break;
                }
              }
              if (hasActualSideBySide) break;
            }
            return {
              title: sec.getAttribute('aria-label') || '',
              declaredLayout,
              actualLayout: hasActualSideBySide ? '2-col' : 'stack',
            };
          });

          return {
            renderMode,
            stateTitle,
            sections,
          };
        });

        if (cardMeta.renderMode === 'annotated-screenshot') {
          cards.push({
            renderMode: 'annotated-screenshot',
            basedOnExistingPage: true,
            ...(cardMeta.stateTitle ? { stateTitle: cardMeta.stateTitle } : {}),
            imageAlt: cardMeta.imageAlt,
            ...(cardMeta.badges.length ? { badges: cardMeta.badges } : {}),
            deltaAnnotations: cardMeta.deltaAnnotations,
          });
        } else if (cardMeta.renderMode === 'external-ref') {
          cards.push({
            renderMode: 'external-ref',
            title: cardMeta.extTitle,
            description: cardMeta.extDesc,
          });
        } else {
          const rawSnap = await cardLoc.ariaSnapshot();
          const cleanedAriaTree = cleanAriaSnapshot(rawSnap);
          const nonStackLayouts = Object.fromEntries(
            cardMeta.sections
              .filter((s) => s.actualLayout !== 'stack')
              .map((s) => [s.title, s.actualLayout])
          );
          cards.push({
            renderMode: 'component',
            ...(cardMeta.stateTitle ? { stateTitle: cardMeta.stateTitle } : {}),
            ...(Object.keys(nonStackLayouts).length ? { multiColSections: nonStackLayouts } : {}),
            aria: cleanedAriaTree,
          });
        }
      }

      const roleSet = new Set(cards.map((c) => c.renderMode));
      const nodeRenderMode =
        roleSet.size > 1 ? 'mixed' : cards[0]?.renderMode ?? 'component';
      if (nodeRenderMode !== 'mixed') {
        for (const c of cards) {
          delete c.renderMode;
        }
      }

      if (cards.length > 1 && cards[0].aria) {
        const baseLines = new Set(cards[0].aria.split('\n').map((x) => x.trim()));
        for (let ci = 1; ci < cards.length; ci++) {
          if (!cards[ci].aria) continue;
          const lines = cards[ci].aria.split('\n');
          const diff = lines.filter((l) => !baseLines.has(l.trim())).map((x) => x.trim());
          if (diff.length > 0 && diff.length < lines.length) {
            cards[ci].ariaDeltaFromCard0 = diff.join('\n');
            delete cards[ci].aria;
          }
        }
      }

      nodeManifestMap.set(nDef.nodeId, {
        nodeId: nDef.nodeId,
        canvasId: nDef.canvasId,
        title: nDef.title,
        pageOrigin: nDef.pageOrigin,
        renderMode: nodeRenderMode,
        cards,
      });
    }
  }

  await browser.close();
  if (errors.length) {
    throw new Error(`Page errors during manifest capture: ${errors.join('; ')}`);
  }

  if (nodeManifestMap.size !== meta.nodes.length) {
    throw new Error(
      `Manifest node count mismatch: captured ${nodeManifestMap.size}, expected ${meta.nodes.length}`
    );
  }

  const manifest = {
    schemaVersion: 'ue-ai-manifest/v1',
    version: meta.version,
    authorityNotice: {
      summary: '仅供交互风格与结构参考，开发须结合最新需求基线文档与既有工程代码（不写死需求文件名）。',
      authoritativeFor: [
        '页面分组骨架、横纵并列/堆叠排布顺序与状态拆分粒度',
        '控件选型（单选/下拉/开关/多行复选）、显隐/清空联动、校验位置与跳转流向',
      ],
      nonAuthoritativeFor: [
        '字段增删与最终字段清单（冲突时以最新需求基线文档为准）',
        '占位示例值、临时样式 Token、CSS 类名、内部状态 key 及后端接口契约',
      ],
      annotatedScreenshotRule:
        'annotated-screenshot 节点基于存量页面，按 deltaAnnotations 增量改造，严禁整页重写。',
      developerConfirmationRequired:
        '上述范围之外的内容或与需求基线冲突处，一律以最新需求基线为准并经开发者确认。',
    },
    navigation: {
      groups: meta.groups,
      canvases: meta.canvases.map((c) => ({
        canvasId: c.canvasId,
        groupId: c.groupId,
        title: c.title,
      })),
      features: meta.features.map((f) => ({
        featureId: f.featureId,
        canvasId: f.canvasId,
        anchorNodeId: f.anchorNodeId,
        name: f.name,
      })),
    },
    edgeSemantics: Object.fromEntries(
      Object.entries(meta.edgeStyleTokens).map(([k, v]) => [
        k,
        { label: v.label, color: v.color, dasharray: v.dasharray ?? 'solid' },
      ])
    ),
    flows: meta.transitions.map((t) => ({
      id: t.transitionId,
      from: `${t.sourceNodeId}:${t.sourceHandle}`,
      to: `${t.targetNodeId}:${t.targetHandle}`,
      edgeType: t.edgeType,
      label: t.label,
      ...(t.isExternalTarget ? { isExternalTarget: true } : {}),
    })),
    nodes: meta.nodes.map((n) => nodeManifestMap.get(n.nodeId)),
  };

  const jsonText = JSON.stringify(manifest).replace(/</g, '\\u003c');
  const jsonBytes = Buffer.byteLength(jsonText, 'utf8');
  if (jsonBytes > MAX_MANIFEST_BYTES) {
    throw new Error(
      `#ue-ai-manifest size (${jsonBytes} bytes) exceeds limit (${MAX_MANIFEST_BYTES} bytes).`
    );
  }

  const rawHtml = stripExistingManifest(fs.readFileSync(DIST_HTML, 'utf8'));
  const marker = '</title>';
  const idx = rawHtml.indexOf(marker);
  if (idx === -1) {
    throw new Error('Could not find </title> in dist-single/index.html');
  }

  const insertPos = idx + marker.length;
  if (Buffer.byteLength(rawHtml.slice(0, insertPos), 'utf8') > MAX_HEAD_OFFSET) {
    throw new Error(`Manifest insertion offset exceeds ${MAX_HEAD_OFFSET} bytes.`);
  }

  const manifestBlock = `\n    <!-- UE-AI-MANIFEST:START (bytes: ${jsonBytes}; read until END and ignore bundled app JS below) -->\n    <script type="application/json" id="ue-ai-manifest">${jsonText}</script>\n    <!-- UE-AI-MANIFEST:END -->`;
  const finalHtml = rawHtml.slice(0, insertPos) + manifestBlock + rawHtml.slice(insertPos);

  // 二次解析校验
  JSON.parse(jsonText);

  fs.writeFileSync(DIST_HTML, finalHtml, 'utf8');
  if (EXTRA_OUT_HTML && path.resolve(EXTRA_OUT_HTML) !== path.resolve(DIST_HTML)) {
    fs.mkdirSync(path.dirname(EXTRA_OUT_HTML), { recursive: true });
    fs.writeFileSync(EXTRA_OUT_HTML, finalHtml, 'utf8');
  }

  const reviewLines = [
    `# UE Review Notes (${meta.projectTitle} | ${meta.version})`,
    '# Plaintext export of StateUnitCard conditions & dev-notes (kept outside HTML to save tokens)',
    '',
  ];
  for (const nDef of meta.nodes) {
    const info = nodeReviewNotesMap.get(nDef.nodeId);
    if (!info) continue;
    if (info.stateCards.length === 0 && info.standaloneNotes.length === 0) continue;
    reviewLines.push(`## ${nDef.nodeId} | ${nDef.title} (${nDef.canvasId})`);
    for (const sc of info.stateCards) {
      if (sc.stateTitle) reviewLines.push(`### ${sc.stateTitle}`);
      for (const c of sc.conditions) {
        reviewLines.push(`- [Condition] ${c}`);
      }
      for (const note of sc.notes) {
        const prefix = note.title ? `[${note.title}] ` : '';
        for (const line of note.lines) {
          reviewLines.push(`- ${prefix}${line}`);
        }
      }
    }
    for (const note of info.standaloneNotes) {
      if (note.title) reviewLines.push(`- [${note.title}]`);
      for (const line of note.lines) {
        reviewLines.push(`  - ${line}`);
      }
    }
    reviewLines.push('');
  }
  const reviewNotesText = `${reviewLines.join('\n').trim()}\n`;
  fs.writeFileSync(REVIEW_NOTES_PATH, reviewNotesText, 'utf8');
  if (
    EXTRA_REVIEW_NOTES_PATH &&
    path.resolve(EXTRA_REVIEW_NOTES_PATH) !== path.resolve(REVIEW_NOTES_PATH)
  ) {
    fs.mkdirSync(path.dirname(EXTRA_REVIEW_NOTES_PATH), { recursive: true });
    fs.writeFileSync(EXTRA_REVIEW_NOTES_PATH, reviewNotesText, 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        distHtml: DIST_HTML,
        extraOutHtml: EXTRA_OUT_HTML,
        reviewNotesPath: REVIEW_NOTES_PATH,
        extraReviewNotesPath: EXTRA_REVIEW_NOTES_PATH,
        reviewNotesBytes: Buffer.byteLength(reviewNotesText, 'utf8'),
        manifestJsonBytes: jsonBytes,
        manifestJsonKB: Number((jsonBytes / 1024).toFixed(2)),
        headInsertOffsetBytes: Buffer.byteLength(rawHtml.slice(0, insertPos), 'utf8'),
        nodeCount: manifest.nodes.length,
        flowCount: manifest.flows.length,
        browserSource: browserTarget.label,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
