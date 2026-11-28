import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import type { ExposedWireflowMeta } from '../src/data/wireflowModel';

const SPEC_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SPEC_DIR, '..');
const TARGET_HTML_PATH = process.env.UE_TARGET_HTML
  ? path.resolve(REPO_ROOT, process.env.UE_TARGET_HTML)
  : path.join(REPO_ROOT, 'dist-single', 'index.html');
const TARGET_URL = pathToFileURL(TARGET_HTML_PATH).toString();

const UI_BANNED_DEV_WORDS_RE =
  /(?:字段\s*\d+|规则\s*\d+|\b[FRSC]\d{2,}\b|（可改）|（只读）|（锁定）|（默认）|（回填）|多状态拆分|锁定标注|整改版|\bv\d+\.\d+\b)/i;
const GROUP_BANNED_RE = /第[一二三四五六七八九十\d]+批|Batch\s*\d+|Phase\s*\d+/i;
const CANVAS_BANNED_RE = /^画布[｜|:：]/;
const FEATURE_BANNED_RE =
  /(?:^|\s)F\d{2,}|多状态拆分|含折叠|锁定标注|初始态|默认态|完整母图|异常卡片|回填与联动|整改版|(?:\bv\d+\b)/i;

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${r},${g},${b})`;
}

test('G3-01..G3-12 通用自动化验收门禁（离线单文件）', async ({ page }) => {
  expect(fs.existsSync(TARGET_HTML_PATH), `Missing target HTML: ${TARGET_HTML_PATH}`).toBe(true);

  const externalRequests: string[] = [];
  const pageErrors: string[] = [];

  await page.route('**/*', (route) => {
    const reqUrl = route.request().url();
    if (
      reqUrl.startsWith('file://') ||
      reqUrl.startsWith('data:') ||
      reqUrl.startsWith('blob:') ||
      reqUrl.startsWith('http://127.0.0.1') ||
      reqUrl.startsWith('http://localhost')
    ) {
      return route.continue();
    }
    externalRequests.push(reqUrl);
    return route.abort();
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // G3-09a: 静态源码前 500 字节内嵌 #ue-ai-manifest 与体积检查
  const rawHtml = fs.readFileSync(TARGET_HTML_PATH, 'utf8');
  const titleEndIdx = rawHtml.indexOf('</title>');
  const manifestStartIdx = rawHtml.indexOf('id="ue-ai-manifest"');
  expect(titleEndIdx).toBeGreaterThan(0);
  expect(manifestStartIdx).toBeGreaterThan(titleEndIdx);
  expect(Buffer.byteLength(rawHtml.slice(0, titleEndIdx + '</title>'.length), 'utf8')).toBeLessThanOrEqual(500);

  const manifestMatch = rawHtml.match(
    /<script type="application\/json" id="ue-ai-manifest">([\s\S]*?)<\/script>/
  );
  expect(manifestMatch, 'Missing #ue-ai-manifest script tag').toBeTruthy();
  const manifestRaw = manifestMatch![1];
  expect(Buffer.byteLength(manifestRaw, 'utf8')).toBeLessThanOrEqual(46080);
  const manifest = JSON.parse(manifestRaw);
  expect(manifest.authorityNotice?.summary).toBeTruthy();
  expect(manifest.authorityNotice?.developerConfirmationRequired).toBeTruthy();

  await page.goto(TARGET_URL, { waitUntil: 'load' });
  await page.waitForTimeout(350);

  const meta = (await page.evaluate(() => window.__UE_WIREFLOW_META__)) as ExposedWireflowMeta;
  expect(meta, 'window.__UE_WIREFLOW_META__ missing').toBeTruthy();

  // G3-09b: manifest 节点 100% 覆盖
  expect(manifest.nodes.length).toBe(meta.nodes.length);

  // G3-01: 左侧目录三层零禁词、字数合规、画布拼接名一致、可调宽与定位
  const docTitle = await page.title();
  expect(docTitle.trim().length).toBeGreaterThan(0);
  for (const g of meta.groups) {
    expect(GROUP_BANNED_RE.test(g.name), `Group banned term: ${g.name}`).toBe(false);
  }
  for (const c of meta.canvases) {
    expect(CANVAS_BANNED_RE.test(c.title), `Canvas prefix banned: ${c.title}`).toBe(false);
    expect(c.title).toBe(c.independentPages.join(' · '));
  }
  for (const f of meta.features) {
    expect(FEATURE_BANNED_RE.test(f.name), `Feature banned term: ${f.name}`).toBe(false);
    expect(f.name.length).toBeGreaterThanOrEqual(2);
    expect(f.name.length).toBeLessThanOrEqual(20);
  }

  // 测试侧栏调宽
  const sidebarBefore = (await page.getByTestId('left-sidebar').boundingBox())!.width;
  const resizerBox = (await page.getByTestId('sidebar-resizer').boundingBox())!;
  await page.mouse.move(resizerBox.x + 2, resizerBox.y + 100);
  await page.mouse.down();
  await page.mouse.move(resizerBox.x + 42, resizerBox.y + 100);
  await page.mouse.up();
  const sidebarAfter = (await page.getByTestId('left-sidebar').boundingBox())!.width;
  expect(sidebarAfter).toBeGreaterThan(sidebarBefore + 20);

  // G3-11: 参考图 N/N 处置一致性
  const nodeById = new Map(meta.nodes.map((n) => [n.nodeId, n]));
  for (const ref of meta.referenceImages) {
    if (ref.status === 'bound') {
      expect(ref.nodeIds?.length ?? 0).toBeGreaterThan(0);
      for (const nid of ref.nodeIds ?? []) {
        const n = nodeById.get(nid);
        expect(n, `Bound ref node missing: ${nid}`).toBeTruthy();
        if (n!.pageOrigin === 'existing') {
          expect(['annotated-screenshot', 'mixed']).toContain(n!.renderMode);
        }
      }
    } else {
      expect(ref.unusedReason?.trim().length ?? 0).toBeGreaterThan(0);
    }
  }

  const allProductUiTexts: string[] = [];
  const allDevNoteTexts: string[] = [];
  const sharedBlockMetrics = new Map<
    string,
    Array<{ nodeId: string; title: string; layout: string; labelWidths: number[] }>
  >();

  // 逐画布全量巡检（同时覆盖多画布切换）
  for (const canvas of meta.canvases) {
    await page.getByTestId(`nav-canvas-${canvas.canvasId}`).click();
    await page.waitForTimeout(350);

    const canvasNodes = meta.nodes.filter((n) => n.canvasId === canvas.canvasId);
    const canvasTransitions = meta.transitions.filter((t) => t.canvasId === canvas.canvasId);

    // G3-12: 单画布节点数 > 15 软告警（不阻断连通图规则）
    if (canvasNodes.length > meta.layoutTokens.recommendedMaxNodesPerCanvas) {
      console.warn(
        `[G3-12 WARN] Canvas "${canvas.title}" has ${canvasNodes.length} nodes (> ${meta.layoutTokens.recommendedMaxNodesPerCanvas}); consider visual zoning.`
      );
    }

    // G3-02: 零 .wf-ports-strip 抽象端口条 + 100% 控件直连 + 圆点与连线同色 + 无悬空未连线锚点
    expect(await page.locator('.wf-ports-strip, .wf-port-list').count()).toBe(0);
    for (const t of canvasTransitions) {
      const expectedRgb = hexToRgb(meta.edgeStyleTokens[t.edgeType].color);
      const handleOk = await page.evaluate(
        ({ transitionId, nodeId, handleId, rgb }) => {
          const nodeEl = document.querySelector(`[data-testid="wf-node-${nodeId}"]`);
          if (!nodeEl) return { ok: false, reason: 'node missing' };
          const handleEl = nodeEl.querySelector(
            `[data-role="product-ui"] [data-trigger-for] [data-source-handle="${handleId}"]`
          ) as HTMLElement | null;
          if (!handleEl) return { ok: false, reason: 'handle not inside product-ui [data-trigger-for]' };
          const triggerAttr =
            handleEl.closest('[data-trigger-for]')?.getAttribute('data-trigger-for') ?? '';
          if (!triggerAttr.split(/\s+/).includes(handleId)) {
            return { ok: false, reason: `data-trigger-for "${triggerAttr}" lacks ${handleId}` };
          }
          const bg = getComputedStyle(handleEl).backgroundColor.replace(/\s+/g, '').toLowerCase();
          if (bg !== rgb) return { ok: false, reason: `dot color ${bg} !== ${rgb}` };
          const edgeGroup = document.querySelector(`g[data-edge-id="${transitionId}"]`);
          if (!edgeGroup) return { ok: false, reason: 'rendered edge group missing' };
          const edgePath = edgeGroup.querySelector('path.react-flow__edge-path');
          const d = edgePath?.getAttribute('d') || '';
          if (!d || d.length < 4) return { ok: false, reason: 'rendered edge path empty' };
          if (!edgePath?.getAttribute('marker-end')) {
            return { ok: false, reason: 'rendered edge missing marker-end direction arrow' };
          }
          const edgeLabel = document.querySelector(`[data-testid="edge-label-${transitionId}"]`);
          if (!edgeLabel || !(edgeLabel.textContent || '').trim()) {
            return { ok: false, reason: 'rendered edge label missing' };
          }
          return { ok: true, reason: '' };
        },
        { transitionId: t.transitionId, nodeId: t.sourceNodeId, handleId: t.sourceHandle, rgb: expectedRgb }
      );
      expect(handleOk.ok, `G3-02 failed on ${t.transitionId}: ${handleOk.reason}`).toBe(true);
    }

    const danglingHandles = await page.evaluate((usedPairs) => {
      const usedSet = new Set(usedPairs);
      const orphan: string[] = [];
      for (const nodeEl of Array.from(document.querySelectorAll('.wf-screen-shell'))) {
        const testId = nodeEl.getAttribute('data-testid') || '';
        const nodeId = testId.replace(/^wf-node-/, '');
        for (const h of Array.from(nodeEl.querySelectorAll('[data-source-handle]'))) {
          const hid = h.getAttribute('data-source-handle') || '';
          if (!usedSet.has(`${nodeId}:${hid}`)) {
            orphan.push(`${nodeId}:${hid}`);
          }
        }
      }
      return orphan;
    }, canvasTransitions.map((t) => `${t.sourceNodeId}:${t.sourceHandle}`));
    expect(danglingHandles, `G3-02 dangling source handles: ${danglingHandles.join(', ')}`).toEqual([]);

    // G3-03: 点击节点后校验 edgeZ > clickedNodeZ + 同走廊且 Y 区间重叠的多边无共线重合
    if (canvasNodes.length > 0 && canvasTransitions.length > 0) {
      const firstNode = page.getByTestId(`wf-node-${canvasNodes[0].nodeId}`);
      await firstNode.locator('.wf-shell-content').click({ position: { x: 20, y: 20 } });
      await page.waitForTimeout(120);
      const zCheck = await page.evaluate((nid) => {
        const nodeWrap = document
          .querySelector(`[data-testid="wf-node-${nid}"]`)
          ?.closest('.react-flow__node') as HTMLElement | null;
        const edgesLayer = document.querySelector('.react-flow__edges') as HTMLElement | null;
        const labelsLayer = document.querySelector(
          '.react-flow__edgelabel-renderer'
        ) as HTMLElement | null;
        return {
          nodeZ: Number(getComputedStyle(nodeWrap!).zIndex || 0),
          edgeZ: Number(getComputedStyle(edgesLayer!).zIndex || 0),
          labelZ: Number(getComputedStyle(labelsLayer!).zIndex || 0),
        };
      }, canvasNodes[0].nodeId);
      expect(zCheck.edgeZ).toBeGreaterThan(zCheck.nodeZ);
      expect(zCheck.labelZ).toBeGreaterThan(zCheck.edgeZ);

      const laneCollisions = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('g[data-edge-id]'))
          .map((g) => {
            const laneRaw = g.getAttribute('data-lane-x');
            if (!laneRaw) return null;
            const pathEl = g.querySelector('path.react-flow__edge-path') as SVGPathElement | null;
            const box = pathEl ? pathEl.getBBox() : { y: 0, height: 0 };
            return {
              id: g.getAttribute('data-edge-id') || '',
              laneX: Number(laneRaw),
              minY: box.y,
              maxY: box.y + box.height,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const dups: string[] = [];
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const a = items[i];
            const b = items[j];
            const sameLane = Math.abs(a.laneX - b.laneX) <= 2;
            const yOverlap = a.minY < b.maxY - 2 && b.minY < a.maxY - 2;
            if (sameLane && yOverlap) {
              dups.push(`${a.id} & ${b.id} overlap at laneX=${a.laneX}`);
            }
          }
        }
        return dups;
      });
      expect(laneCollisions, `G3-03 collinear edges: ${laneCollisions.join(', ')}`).toEqual([]);

      // G3-03b: 悬停连线标签触发高亮与其余边弱化
      const hoverTarget = canvasTransitions[0];
      await page.getByTestId(`edge-label-${hoverTarget.transitionId}`).hover();
      await page.waitForTimeout(100);
      const hoverState = await page.evaluate((tid) => {
        const targetG = document.querySelector(`g[data-edge-id="${tid}"]`);
        const otherGs = Array.from(document.querySelectorAll('g[data-edge-id]')).filter(
          (g) => g.getAttribute('data-edge-id') !== tid
        );
        const otherDimmed = otherGs.every(
          (g) => Number(getComputedStyle(g as HTMLElement).opacity || 1) < 0.5
        );
        return {
          hovered: targetG?.getAttribute('data-hovered') === 'true',
          otherCount: otherGs.length,
          otherDimmed,
        };
      }, hoverTarget.transitionId);
      expect(hoverState.hovered, `G3-03 hover highlight failed on ${hoverTarget.transitionId}`).toBe(true);
      if (hoverState.otherCount > 0) {
        expect(hoverState.otherDimmed, 'G3-03 non-hovered edges should dim').toBe(true);
      }
      await page.mouse.move(10, 10);
      await page.waitForTimeout(80);
    }

    // G3-08a: 画布内节点零重叠
    const overlaps = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('.wf-screen-shell')).map((el) => ({
        id: el.getAttribute('data-testid') || '',
        rect: el.getBoundingClientRect(),
      }));
      const hits: string[] = [];
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i].rect;
          const b = nodes[j].rect;
          const overlap =
            a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
          if (overlap) hits.push(`${nodes[i].id} overlaps ${nodes[j].id}`);
        }
      }
      return hits;
    });
    expect(overlaps, `G3-08 node overlap: ${overlaps.join('; ')}`).toEqual([]);

    // 逐节点检查 G3-04, G3-05, G3-06, G3-07
    for (const nDef of canvasNodes) {
      const nodeResult = await page.evaluate(
        ({ nodeId, sideMaxWidth, minGap, upstreamHandles }) => {
          const nodeEl = document.querySelector(`[data-testid="wf-node-${nodeId}"]`);
          if (!nodeEl) return { missing: true };

          const productUis = Array.from(nodeEl.querySelectorAll('[data-role="product-ui"]'));
          const devNotes = Array.from(nodeEl.querySelectorAll('[data-role="dev-note"]'));
          const uiTexts = productUis.map((el) => el.textContent || '');
          const noteTexts = devNotes.map((el) => el.textContent || '');

          // G3-05: 存量截图标注检查（naturalWidth > 0、pointer-events: none、elementFromPoint 穿透到 img、零 Lightbox）
          const annotFrames = productUis.filter(
            (el) => el.getAttribute('data-render-mode') === 'annotated-screenshot'
          );
          const screenshotIssues: string[] = [];
          if (nodeEl.querySelector('.annot-zoom-btn, [data-testid="btn-open-lightbox"]')) {
            screenshotIssues.push('Found abolished zoom/lightbox button');
          }
          for (const frame of annotFrames) {
            const img = frame.querySelector('img') as HTMLImageElement | null;
            if (!img || img.naturalWidth <= 0) {
              screenshotIssues.push('Missing loaded screenshot <img> (naturalWidth <= 0)');
              continue;
            }
            const overlays = Array.from(frame.querySelectorAll('.annot-box, .ue-hide-mask')) as HTMLElement[];
            for (const box of overlays) {
              if (getComputedStyle(box).pointerEvents !== 'none') {
                screenshotIssues.push(`Annotation overlay pointer-events must be none`);
              }
              const r = box.getBoundingClientRect();
              const cx = r.left + r.width / 2;
              const cy = r.top + r.height / 2;
              if (cx > 0 && cy > 0 && cx < window.innerWidth && cy < window.innerHeight) {
                const hit = document.elementFromPoint(cx, cy);
                if (hit && hit !== img && !hit.closest('.annot-pill') && !hit.closest('.wf-ctrl-handle')) {
                  screenshotIssues.push(
                    `Center of annotation overlay hits <${hit.tagName.toLowerCase()} class="${hit.className}"> instead of <img>`
                  );
                }
              }
            }
          }

          // G3-06: StateUnitCard 双层卡头、1:1 便签、间距 >= 20px、多卡必有首张默认态、triggerSource 一致
          const stateUnits = Array.from(
            nodeEl.querySelectorAll('[data-testid="state-unit-card"]')
          ) as HTMLElement[];
          const stateIssues: string[] = [];
          const allowNoDefault = nodeEl.querySelector('[data-default-state-na="true"]') !== null;
          if (stateUnits.length >= 2 && !allowNoDefault) {
            if (stateUnits[0].getAttribute('data-state') !== 'default') {
              stateIssues.push(
                'Multi-state branch must mark its first StateUnitCard with isDefault (data-state="default") unless data-default-state-na="true"'
              );
            }
          } else if (stateUnits.length === 1) {
            const hasDefault = stateUnits[0].getAttribute('data-state') === 'default';
            if (!hasDefault && !allowNoDefault) {
              // 单状态分支（如展开默认态）若未豁免也提醒检查默认态标记，但不强制报错以允许纯异常单卡
            }
          }
          for (let i = 0; i < stateUnits.length; i++) {
            const u = stateUnits[i];
            const hdr = u.querySelector('[data-testid="state-card-hdr"]');
            const ui = u.querySelector('[data-role="product-ui"]');
            const note = u.querySelector('[data-role="dev-note"]');
            if (!hdr) stateIssues.push(`Card ${i} missing dual-layer header`);
            if (hdr && ui && ui.contains(hdr)) {
              stateIssues.push(`Card ${i} header must sit outside [data-role="product-ui"]`);
            }
            if (!note) stateIssues.push(`Card ${i} missing 1:1 dev-note`);
            const trigSrc = u.getAttribute('data-trigger-source');
            if (upstreamHandles.length > 0) {
              if (!trigSrc) {
                stateIssues.push(`Card ${i} missing required data-trigger-source (upstream: ${upstreamHandles.join(',')})`);
              } else if (!upstreamHandles.includes(trigSrc)) {
                stateIssues.push(
                  `Card ${i} triggerSource="${trigSrc}" not in upstream [${upstreamHandles.join(',')}]`
                );
              }
            }
            if (i > 0) {
              const prevRect = stateUnits[i - 1].getBoundingClientRect();
              const currRect = u.getBoundingClientRect();
              const viewportScale = u.offsetHeight > 0 ? currRect.height / u.offsetHeight : 1;
              const logicalGap = (currRect.top - prevRect.bottom) / (viewportScale || 1);
              if (logicalGap < minGap - 1) {
                stateIssues.push(
                  `Gap between state card ${i - 1} and ${i} is ${logicalGap.toFixed(1)}px (< ${minGap}px)`
                );
              }
            }
            const layoutAttr = u.getAttribute('data-state-layout');
            const uiW = (ui as HTMLElement | null)?.offsetWidth ?? 0;
            if (uiW > sideMaxWidth && layoutAttr === 'side') {
              stateIssues.push(`Card ${i} uiWidth ${uiW} > ${sideMaxWidth} should use stack layout`);
            }
          }

          // G3-04: 采集共享模块几何指标 + 2-col 缩放无关垂直重叠防塌陷校验
          const sharedBlocks = Array.from(nodeEl.querySelectorAll('[data-shared-block]')).map((sec) => {
            const id = sec.getAttribute('data-shared-block') || '';
            const title = sec.querySelector('.sec-title')?.textContent?.trim() || '';
            const layout = sec.getAttribute('data-ue-layout') || 'stack';
            const labels = Array.from(sec.querySelectorAll('.uf-lbl-sm, .uf-lbl-md, .uf-lbl-lg')).map(
              (el) => (el as HTMLElement).offsetWidth
            );
            return { id, title, layout, labelWidths: labels };
          });

          const layoutIssues: string[] = [];
          for (const sec of Array.from(nodeEl.querySelectorAll('section[data-ue-layout="2-col"]'))) {
            const children = Array.from(sec.children).filter(
              (el) => !el.classList.contains('sec-title')
            );
            if (children.length >= 2) {
              const rects = children.map((c) => c.getBoundingClientRect());
              let hasHorizontalPair = false;
              for (let i = 0; i < rects.length && !hasHorizontalPair; i++) {
                for (let j = i + 1; j < rects.length; j++) {
                  const yOverlap = rects[i].top < rects[j].bottom - 2 && rects[j].top < rects[i].bottom - 2;
                  const xSeparated =
                    rects[i].right <= rects[j].left + 2 || rects[j].right <= rects[i].left + 2;
                  if (yOverlap && xSeparated) {
                    hasHorizontalPair = true;
                    break;
                  }
                }
              }
              if (!hasHorizontalPair) {
                layoutIssues.push(
                  `Section "${sec.getAttribute('aria-label') || ''}" declared 2-col but collapsed to vertical stack`
                );
              }
            }
          }

          return {
            missing: false,
            uiTexts,
            noteTexts,
            screenshotIssues,
            stateIssues,
            layoutIssues,
            sharedBlocks,
          };
        },
        {
          nodeId: nDef.nodeId,
          sideMaxWidth: meta.layoutTokens.stateCardSideMaxWidth,
          minGap: meta.layoutTokens.stateCardMinGapAssert,
          upstreamHandles: canvasTransitions
            .filter((t) => t.targetNodeId === nDef.nodeId)
            .map((t) => t.sourceHandle),
        }
      );

      expect(nodeResult.missing).toBe(false);
      expect(nodeResult.screenshotIssues, `G3-05 failed on ${nDef.nodeId}`).toEqual([]);
      expect(nodeResult.stateIssues, `G3-06 failed on ${nDef.nodeId}`).toEqual([]);
      expect(nodeResult.layoutIssues, `G3-04 2-col collapse on ${nDef.nodeId}`).toEqual([]);

      // G3-07: product-ui 纯净度
      for (const txt of nodeResult.uiTexts ?? []) {
        allProductUiTexts.push(txt);
        expect(
          UI_BANNED_DEV_WORDS_RE.test(txt),
          `G3-07 product-ui contains banned dev word in ${nDef.nodeId}: ${txt.slice(0, 120)}`
        ).toBe(false);
      }
      for (const txt of nodeResult.noteTexts ?? []) {
        allDevNoteTexts.push(txt);
      }

      for (const blk of nodeResult.sharedBlocks ?? []) {
        const list = sharedBlockMetrics.get(blk.id) ?? [];
        list.push({
          nodeId: nDef.nodeId,
          title: blk.title,
          layout: blk.layout,
          labelWidths: blk.labelWidths,
        });
        sharedBlockMetrics.set(blk.id, list);
      }
    }
  }

  // G3-04: 跨状态共享模块外框标题、排布方向与左列标签宽极差 <= 2px
  for (const [blockId, instances] of sharedBlockMetrics.entries()) {
    if (instances.length < 2) continue;
    const base = instances[0];
    for (let i = 1; i < instances.length; i++) {
      expect(instances[i].title, `G3-04 title drift in ${blockId}`).toBe(base.title);
      expect(instances[i].layout, `G3-04 layout drift in ${blockId}`).toBe(base.layout);
      if (base.labelWidths.length > 0 && instances[i].labelWidths.length > 0) {
        const count = Math.min(base.labelWidths.length, instances[i].labelWidths.length);
        for (let k = 0; k < count; k++) {
          expect(
            Math.abs(instances[i].labelWidths[k] - base.labelWidths[k]),
            `G3-04 label[${k}] width drift > 2px in ${blockId}`
          ).toBeLessThanOrEqual(2);
        }
      }
    }
  }

  // G3-01b: 全量一级功能点击定位可见且不被遮挡
  for (const feat of meta.features) {
    await page.getByTestId(`nav-feature-${feat.featureId}`).click();
    await page.waitForTimeout(350);
    const vis = await page.evaluate((nid) => {
      const container = document.querySelector('[data-testid="wireflow-container"]')?.getBoundingClientRect();
      const target = document.querySelector(`[data-testid="wf-node-${nid}"]`)?.getBoundingClientRect();
      if (!container || !target) return false;
      return (
        target.width > 0 &&
        target.height > 0 &&
        target.right > container.left + 20 &&
        target.left < container.right - 20 &&
        target.bottom > container.top + 20 &&
        target.top < container.bottom - 20
      );
    }, feat.anchorNodeId);
    expect(vis, `G3-01 feature "${feat.name}" (${feat.featureId}) failed to locate visible anchor ${feat.anchorNodeId}`).toBe(true);
  }

  // G3-08b: 切回第一画布验证：正文拖选不拖节点、标题栏拖拽+边路径重算+内存重置、连线点击跳远端、拖选标签不误跳
  await page.getByTestId(`nav-canvas-${meta.canvases[0].canvasId}`).click();
  await page.waitForTimeout(380);

  const dragNodeId = meta.nodes.find((n) => n.canvasId === meta.canvases[0].canvasId)!.nodeId;
  const contentBox = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-content')
    .boundingBox())!;
  const barBoxBeforeTextSelect = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-bar')
    .boundingBox())!;
  await page.mouse.move(contentBox.x + 16, contentBox.y + 18);
  await page.mouse.down();
  await page.mouse.move(contentBox.x + 80, contentBox.y + 18, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const barBoxAfterTextSelect = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-bar')
    .boundingBox())!;
  expect(
    Math.hypot(barBoxAfterTextSelect.x - barBoxBeforeTextSelect.x, barBoxAfterTextSelect.y - barBoxBeforeTextSelect.y),
    'G3-08 dragging inside .wf-shell-content must not move node'
  ).toBeLessThan(3);

  const attachedEdge = meta.transitions.find(
    (t) => t.canvasId === meta.canvases[0].canvasId && (t.sourceNodeId === dragNodeId || t.targetNodeId === dragNodeId)
  );
  const edgePathBeforeDrag = attachedEdge
    ? await page
        .locator(`g[data-edge-id="${attachedEdge.transitionId}"] path.react-flow__edge-path`)
        .getAttribute('d')
    : null;

  const barBoxBefore = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-bar')
    .boundingBox())!;
  const barCenterX = barBoxBefore.x + barBoxBefore.width / 2;
  const barCenterY = barBoxBefore.y + barBoxBefore.height / 2;
  await page.mouse.move(barCenterX, barCenterY);
  await page.mouse.down();
  await page.mouse.move(barCenterX + 80, barCenterY + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(180);
  const barBoxAfterDrag = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-bar')
    .boundingBox())!;
  expect(Math.hypot(barBoxAfterDrag.x - barBoxBefore.x, barBoxAfterDrag.y - barBoxBefore.y)).toBeGreaterThan(20);
  if (attachedEdge && edgePathBeforeDrag) {
    const edgePathAfterDrag = await page
      .locator(`g[data-edge-id="${attachedEdge.transitionId}"] path.react-flow__edge-path`)
      .getAttribute('d');
    expect(edgePathAfterDrag, 'G3-08 edge path should recalculate after node drag').not.toBe(edgePathBeforeDrag);
  }

  // 点击重置排版恢复并校验坐标复位
  await page.getByTestId('btn-reset-layout').click();
  await page.waitForTimeout(380);
  const barBoxAfterReset = (await page
    .getByTestId(`wf-node-${dragNodeId}`)
    .locator('.wf-shell-bar')
    .boundingBox())!;
  expect(
    Math.hypot(barBoxAfterReset.x - barBoxBefore.x, barBoxAfterReset.y - barBoxBefore.y),
    'G3-08 reset-layout should restore node position'
  ).toBeLessThan(12);

  // 点击连线标签跳转远端
  const firstEdge = meta.transitions.find((t) => t.canvasId === meta.canvases[0].canvasId);
  if (firstEdge) {
    const vpBeforeJump = await page
      .locator('.react-flow__viewport')
      .evaluate((el) => getComputedStyle(el).transform);
    const labelLoc = page.getByTestId(`edge-label-${firstEdge.transitionId}`);
    await labelLoc.click();
    await page.waitForTimeout(380);
    const vpAfterJump = await page
      .locator('.react-flow__viewport')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(vpAfterJump).not.toBe(vpBeforeJump);

    // 拖选连线标签文字不误触发跳转
    await page.getByTestId('btn-reset-layout').click();
    await page.waitForTimeout(300);
    const vpBeforeSelect = await page
      .locator('.react-flow__viewport')
      .evaluate((el) => getComputedStyle(el).transform);
    const lblBox = (await labelLoc.boundingBox())!;
    await page.mouse.move(lblBox.x + 6, lblBox.y + lblBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(lblBox.x + Math.min(lblBox.width - 6, 60), lblBox.y + lblBox.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    await page.waitForTimeout(350);
    const vpAfterSelect = await page
      .locator('.react-flow__viewport')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(vpAfterSelect).toBe(vpBeforeSelect);
  }

  // G3-10: 引号定稿文案一字不差出现
  const joinedUi = allProductUiTexts.join('\n');
  const joinedNote = allDevNoteTexts.join('\n');
  for (const q of meta.requiredQuotedCopy) {
    const pool =
      q.scope === 'product-ui'
        ? joinedUi
        : q.scope === 'dev-note'
          ? joinedNote
          : `${joinedUi}\n${joinedNote}`;
    expect(pool.includes(q.text), `G3-10 missing verbatim copy [${q.id}]: "${q.text}"`).toBe(true);
  }

  expect(externalRequests, `Offline external requests blocked: ${externalRequests.join(', ')}`).toEqual([]);
  expect(pageErrors, `Runtime page errors: ${pageErrors.join('; ')}`).toEqual([]);
});
