export type EdgeSemanticType = 'primary' | 'in_place' | 'recovery' | 'error' | 'external';

export interface EdgeStyleToken {
  label: string;
  color: string;
  strokeWidth: number;
  dasharray?: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export const EDGE_STYLE_TOKENS: Record<EdgeSemanticType, EdgeStyleToken> = {
  primary: {
    label: '主正向流程',
    color: '#1677FF',
    strokeWidth: 2,
    badgeBg: '#EFF6FF',
    badgeBorder: '#93C5FD',
    badgeText: '#1D4ED8',
  },
  in_place: {
    label: '同页展开 / 状态派生',
    color: '#0891B2',
    strokeWidth: 2,
    dasharray: '4 3',
    badgeBg: '#ECFEFF',
    badgeBorder: '#67E8F9',
    badgeText: '#0E7490',
  },
  recovery: {
    label: '逆向 / 返回 / 撤回',
    color: '#D97706',
    strokeWidth: 2,
    dasharray: '6 4',
    badgeBg: '#FFFBEB',
    badgeBorder: '#FCD34D',
    badgeText: '#B45309',
  },
  error: {
    label: '异常 / 拦截 / 锁定',
    color: '#FF4D4F',
    strokeWidth: 2,
    badgeBg: '#FFF1F0',
    badgeBorder: '#FFA39E',
    badgeText: '#CF1322',
  },
  external: {
    label: '跨端 / 外部系统',
    color: '#7C3AED',
    strokeWidth: 2,
    dasharray: '8 4 2 4',
    badgeBg: '#F5F3FF',
    badgeBorder: '#C4B5FD',
    badgeText: '#6D28D9',
  },
};

export const LAYOUT_TOKENS = {
  sidebarDefaultWidth: 240,
  sidebarMinWidth: 180,
  sidebarMaxWidth: 420,
  labelWidthSm: 88,
  labelWidthMd: 136,
  labelWidthLg: 168,
  stateCardSideMaxWidth: 720,
  stateCardGap: 24,
  stateCardMinGapAssert: 20,
  devNoteWidth: 280,
  canvasMinZoom: 0.1,
  canvasMaxZoom: 5,
  jumpMinZoom: 0.65,
  jumpDurationMs: 280,
  jumpHighlightMs: 650,
  recommendedMaxNodesPerCanvas: 15,
  manifestMaxHeadOffset: 500,
  manifestMaxBytes: 46080,
} as const;

export interface GroupDef {
  groupId: string;
  name: string;
}

export interface CanvasDef {
  canvasId: string;
  groupId: string;
  independentPages: string[];
  title: string;
}

export interface FeatureDef {
  featureId: string;
  canvasId: string;
  anchorNodeId: string;
  name: string;
}

export interface SceneDef {
  sceneId: string;
  canvasId: string;
  name: string;
  pageOrigin: 'existing' | 'new';
  referenceImage?: string;
}

export interface InPortDef {
  id: string;
  label: string;
  side?: 'left' | 'right';
}

export type NodeRenderMode = 'component' | 'annotated-screenshot' | 'mixed' | 'external-ref';

export interface NodeInstanceDef {
  nodeId: string;
  sceneId: string;
  canvasId: string;
  screenKey: string;
  title: string;
  x: number;
  y: number;
  width: number;
  pageOrigin: 'existing' | 'new';
  renderMode: NodeRenderMode;
  inPorts: InPortDef[];
  isEntry?: boolean;
  isExit?: boolean;
}

export interface TransitionDef {
  transitionId: string;
  canvasId: string;
  sourceNodeId: string;
  sourceHandle: string;
  targetNodeId: string;
  targetHandle: string;
  edgeType: EdgeSemanticType;
  label: string;
  isExternalTarget?: boolean;
}

export interface ReferenceImageDisposition {
  file: string;
  status: 'bound' | 'unused';
  nodeIds?: string[];
  unusedReason?: string;
}

export interface QuotedCopyRequirement {
  id: string;
  text: string;
  scope?: 'product-ui' | 'dev-note' | 'any';
}

export interface WireflowProjectModel {
  version: string;
  projectTitle: string;
  groups: GroupDef[];
  canvases: CanvasDef[];
  features: FeatureDef[];
  scenes: SceneDef[];
  nodes: NodeInstanceDef[];
  transitions: TransitionDef[];
  referenceImages: ReferenceImageDisposition[];
  requiredQuotedCopy: QuotedCopyRequirement[];
}

export const SIDEBAR_BANNED_GROUP_RE = /第[一二三四五六七八九十\d]+批|Batch\s*\d+|Phase\s*\d+/i;
export const SIDEBAR_BANNED_CANVAS_RE = /^画布[｜|:：]/;
export const SIDEBAR_BANNED_FEATURE_RE =
  /(?:^|\s)F\d{2,}|多状态拆分|含折叠|锁定标注|初始态|默认态|完整母图|异常卡片|回填与联动|整改版|(?:\bv\d+\b)/i;

export function validateWireflowModel(model: WireflowProjectModel): void {
  const errors: string[] = [];

  const groupIds = new Set<string>();
  for (const g of model.groups) {
    if (groupIds.has(g.groupId)) errors.push(`Duplicate groupId: ${g.groupId}`);
    groupIds.add(g.groupId);
    if (SIDEBAR_BANNED_GROUP_RE.test(g.name)) {
      errors.push(`Group "${g.name}" contains banned batch/phase term.`);
    }
  }

  const canvasMap = new Map<string, CanvasDef>();
  for (const c of model.canvases) {
    if (canvasMap.has(c.canvasId)) errors.push(`Duplicate canvasId: ${c.canvasId}`);
    canvasMap.set(c.canvasId, c);
    if (!groupIds.has(c.groupId)) {
      errors.push(`Canvas "${c.canvasId}" references missing groupId "${c.groupId}".`);
    }
    if (SIDEBAR_BANNED_CANVAS_RE.test(c.title)) {
      errors.push(`Canvas "${c.title}" must not start with redundant "画布｜" prefix.`);
    }
    if (new Set(c.independentPages).size !== c.independentPages.length) {
      errors.push(`Canvas "${c.canvasId}" independentPages contains duplicate page names.`);
    }
    const expectedTitle = c.independentPages.join(' · ');
    if (c.independentPages.length === 0 || c.title !== expectedTitle) {
      errors.push(
        `Canvas "${c.canvasId}" title "${c.title}" does not match independentPages "${expectedTitle}".`
      );
    }
  }

  const sceneMap = new Map<string, SceneDef>();
  for (const s of model.scenes) {
    if (sceneMap.has(s.sceneId)) errors.push(`Duplicate sceneId: ${s.sceneId}`);
    sceneMap.set(s.sceneId, s);
    if (!canvasMap.has(s.canvasId)) {
      errors.push(`Scene "${s.sceneId}" references missing canvasId "${s.canvasId}".`);
    }
  }

  const referencedSceneIds = new Set<string>();
  const nodeMap = new Map<string, NodeInstanceDef>();
  for (const n of model.nodes) {
    if (nodeMap.has(n.nodeId)) errors.push(`Duplicate nodeId: ${n.nodeId}`);
    nodeMap.set(n.nodeId, n);
    referencedSceneIds.add(n.sceneId);
    if (!canvasMap.has(n.canvasId)) {
      errors.push(`Node "${n.nodeId}" references missing canvasId "${n.canvasId}".`);
    }
    const scene = sceneMap.get(n.sceneId);
    if (!scene) {
      errors.push(`Node "${n.nodeId}" references missing sceneId "${n.sceneId}".`);
    } else if (scene.canvasId !== n.canvasId) {
      errors.push(
        `Node "${n.nodeId}" canvasId "${n.canvasId}" differs from scene "${n.sceneId}" canvasId "${scene.canvasId}".`
      );
    }
    if (
      n.pageOrigin === 'existing' &&
      scene?.referenceImage &&
      n.renderMode !== 'annotated-screenshot' &&
      n.renderMode !== 'mixed'
    ) {
      errors.push(
        `Existing node "${n.nodeId}" has referenceImage "${scene.referenceImage}" and must use "annotated-screenshot" or "mixed".`
      );
    }
  }

  for (const s of model.scenes) {
    if (!referencedSceneIds.has(s.sceneId)) {
      errors.push(`Scene "${s.sceneId}" is orphaned (not rendered by any node).`);
    }
  }

  for (const f of model.features) {
    if (!canvasMap.has(f.canvasId)) {
      errors.push(`Feature "${f.featureId}" references missing canvasId "${f.canvasId}".`);
    }
    const anchor = nodeMap.get(f.anchorNodeId);
    if (!anchor) {
      errors.push(`Feature "${f.featureId}" references missing anchorNodeId "${f.anchorNodeId}".`);
    } else if (anchor.canvasId !== f.canvasId) {
      errors.push(
        `Feature "${f.featureId}" anchor "${f.anchorNodeId}" is not in canvas "${f.canvasId}".`
      );
    }
    if (SIDEBAR_BANNED_FEATURE_RE.test(f.name)) {
      errors.push(`Feature "${f.name}" contains banned meta/review term.`);
    }
    if (f.name.length < 2 || f.name.length > 20) {
      errors.push(`Feature "${f.name}" length (${f.name.length}) outside recommended 2..20 chars.`);
    }
  }

  const transitionIds = new Set<string>();
  for (const t of model.transitions) {
    if (transitionIds.has(t.transitionId)) errors.push(`Duplicate transitionId: ${t.transitionId}`);
    transitionIds.add(t.transitionId);
    const src = nodeMap.get(t.sourceNodeId);
    const dst = nodeMap.get(t.targetNodeId);
    if (!src) errors.push(`Transition "${t.transitionId}" missing sourceNodeId "${t.sourceNodeId}".`);
    if (!dst) errors.push(`Transition "${t.transitionId}" missing targetNodeId "${t.targetNodeId}".`);
    if (src && src.canvasId !== t.canvasId) {
      errors.push(`Transition "${t.transitionId}" source "${src.nodeId}" not in canvas "${t.canvasId}".`);
    }
    if (dst && dst.canvasId !== t.canvasId) {
      errors.push(`Transition "${t.transitionId}" target "${dst.nodeId}" not in canvas "${t.canvasId}".`);
    }
    if (src && src.renderMode === 'external-ref') {
      errors.push(`Transition "${t.transitionId}" source "${src.nodeId}" cannot be an external-ref node.`);
    }
    if (dst && t.isExternalTarget && dst.renderMode !== 'external-ref') {
      errors.push(
        `Transition "${t.transitionId}" isExternalTarget=true but target "${dst.nodeId}" renderMode is "${dst.renderMode}".`
      );
    }
    if (dst && !dst.inPorts.some((p) => p.id === t.targetHandle)) {
      errors.push(
        `Transition "${t.transitionId}" targetHandle "${t.targetHandle}" not declared on "${dst.nodeId}".`
      );
    }
  }

  for (const ref of model.referenceImages) {
    if (ref.status === 'bound') {
      if (!ref.nodeIds?.length) {
        errors.push(`Bound reference image "${ref.file}" must list nodeIds.`);
      } else {
        for (const nid of ref.nodeIds) {
          if (!nodeMap.has(nid)) {
            errors.push(`Reference image "${ref.file}" binds missing nodeId "${nid}".`);
          }
        }
      }
    } else if (!ref.unusedReason?.trim()) {
      errors.push(`Unused reference image "${ref.file}" must state unusedReason.`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Wireflow model validation failed:\n- ${errors.join('\n- ')}`);
  }
}

export interface ExposedWireflowMeta extends WireflowProjectModel {
  edgeStyleTokens: typeof EDGE_STYLE_TOKENS;
  layoutTokens: typeof LAYOUT_TOKENS;
}

declare global {
  interface Window {
    __UE_WIREFLOW_META__?: ExposedWireflowMeta;
  }
}

export function exposeWireflowMeta(model: WireflowProjectModel): void {
  validateWireflowModel(model);
  if (typeof window !== 'undefined') {
    window.__UE_WIREFLOW_META__ = {
      ...model,
      edgeStyleTokens: EDGE_STYLE_TOKENS,
      layoutTokens: LAYOUT_TOKENS,
    };
  }
}

/**
 * 模板内置通用示范模型（跨端通用示例，新项目按实际需求替换此文件数据部分即可）
 */
export const DEMO_WIREFLOW_MODEL: WireflowProjectModel = {
  version: 'template-v0.9',
  projectTitle: '通用 Wireflow 交互稿模板',
  groups: [{ groupId: 'g-admin', name: '管理后台（Web）' }],
  canvases: [
    {
      canvasId: 'c-rule-config',
      groupId: 'g-admin',
      independentPages: ['规则列表', '新增规则'],
      title: '规则列表 · 新增规则',
    },
    {
      canvasId: 'c-audit-detail',
      groupId: 'g-admin',
      independentPages: ['审核详情'],
      title: '审核详情',
    },
  ],
  features: [
    {
      featureId: 'feat-list',
      canvasId: 'c-rule-config',
      anchorNodeId: 'n-rule-list',
      name: '规则列表管理',
    },
    {
      featureId: 'feat-create',
      canvasId: 'c-rule-config',
      anchorNodeId: 'n-create-modal',
      name: '新增规则配置',
    },
    {
      featureId: 'feat-audit',
      canvasId: 'c-audit-detail',
      anchorNodeId: 'n-audit-page',
      name: '审核单处理',
    },
  ],
  scenes: [
    {
      sceneId: 'S01_RULE_LIST',
      canvasId: 'c-rule-config',
      name: '存量规则列表页',
      pageOrigin: 'existing',
      referenceImage: 'demo-existing-list.svg',
    },
    {
      sceneId: 'S02_CREATE_MODAL',
      canvasId: 'c-rule-config',
      name: '新增规则表单弹窗',
      pageOrigin: 'new',
    },
    {
      sceneId: 'S03_MODE_BRANCH',
      canvasId: 'c-rule-config',
      name: '生效模式状态分支',
      pageOrigin: 'new',
    },
    {
      sceneId: 'S03B_ADV_BRANCH',
      canvasId: 'c-rule-config',
      name: '高级选项展开状态',
      pageOrigin: 'new',
    },
    {
      sceneId: 'S03C_QUOTA_BLOCK',
      canvasId: 'c-rule-config',
      name: '配额超限系统拦截',
      pageOrigin: 'new',
    },
    {
      sceneId: 'EXT_APPROVAL_CENTER',
      canvasId: 'c-rule-config',
      name: '外部审批中心',
      pageOrigin: 'existing',
    },
    {
      sceneId: 'S04_AUDIT_PAGE',
      canvasId: 'c-audit-detail',
      name: '存量审核详情页',
      pageOrigin: 'existing',
      referenceImage: 'demo-existing-audit.svg',
    },
    {
      sceneId: 'S05_REJECT_DIALOG',
      canvasId: 'c-audit-detail',
      name: '驳回原因确认框',
      pageOrigin: 'new',
    },
  ],
  nodes: [
    {
      nodeId: 'n-rule-list',
      sceneId: 'S01_RULE_LIST',
      canvasId: 'c-rule-config',
      screenKey: 'rule-list-existing',
      title: '规则列表（存量原图标注）',
      x: 40,
      y: 60,
      width: 640,
      pageOrigin: 'existing',
      renderMode: 'annotated-screenshot',
      inPorts: [{ id: 'in-back-list', label: '返回列表', side: 'right' }],
      isEntry: true,
    },
    {
      nodeId: 'n-create-modal',
      sceneId: 'S02_CREATE_MODAL',
      canvasId: 'c-rule-config',
      screenKey: 'create-rule-modal',
      title: '新增规则弹窗（母图）',
      x: 820,
      y: 40,
      width: 660,
      pageOrigin: 'new',
      renderMode: 'component',
      inPorts: [{ id: 'in-open-create', label: '打开新增弹窗', side: 'left' }],
    },
    {
      nodeId: 'n-mode-branch',
      sceneId: 'S03_MODE_BRANCH',
      canvasId: 'c-rule-config',
      screenKey: 'mode-state-branch',
      title: '生效模式（局部状态分支）',
      x: 1620,
      y: 20,
      width: 980,
      pageOrigin: 'new',
      renderMode: 'component',
      inPorts: [{ id: 'in-from-mode', label: '模式切换派生', side: 'left' }],
    },
    {
      nodeId: 'n-adv-branch',
      sceneId: 'S03B_ADV_BRANCH',
      canvasId: 'c-rule-config',
      screenKey: 'adv-state-branch',
      title: '高级选项（原地展开态）',
      x: 1620,
      y: 620,
      width: 980,
      pageOrigin: 'new',
      renderMode: 'component',
      inPorts: [{ id: 'in-from-collapse', label: '展开高级选项', side: 'left' }],
    },
    {
      nodeId: 'n-quota-block',
      sceneId: 'S03C_QUOTA_BLOCK',
      canvasId: 'c-rule-config',
      screenKey: 'quota-block-dialog',
      title: '配额超限拦截弹窗',
      x: 1620,
      y: 1020,
      width: 520,
      pageOrigin: 'new',
      renderMode: 'component',
      inPorts: [{ id: 'in-from-quota', label: '配额超限拦截', side: 'left' }],
    },
    {
      nodeId: 'n-ext-approval',
      sceneId: 'EXT_APPROVAL_CENTER',
      canvasId: 'c-rule-config',
      screenKey: 'ext-approval',
      title: '外部审批中心',
      x: 1620,
      y: 1380,
      width: 440,
      pageOrigin: 'existing',
      renderMode: 'external-ref',
      inPorts: [{ id: 'in-from-submit', label: '提交后进入审批', side: 'left' }],
      isExit: true,
    },
    {
      nodeId: 'n-audit-page',
      sceneId: 'S04_AUDIT_PAGE',
      canvasId: 'c-audit-detail',
      screenKey: 'audit-detail-existing',
      title: '审核详情（存量原图标注）',
      x: 40,
      y: 60,
      width: 640,
      pageOrigin: 'existing',
      renderMode: 'annotated-screenshot',
      inPorts: [{ id: 'in-cancel-reject', label: '取消返回详情', side: 'right' }],
      isEntry: true,
    },
    {
      nodeId: 'n-reject-dialog',
      sceneId: 'S05_REJECT_DIALOG',
      canvasId: 'c-audit-detail',
      screenKey: 'reject-dialog',
      title: '驳回原因确认框',
      x: 820,
      y: 120,
      width: 520,
      pageOrigin: 'new',
      renderMode: 'component',
      inPorts: [{ id: 'in-open-reject', label: '点击驳回', side: 'left' }],
      isExit: true,
    },
  ],
  transitions: [
    {
      transitionId: 'T01',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-rule-list',
      sourceHandle: 'trig-new-rule',
      targetNodeId: 'n-create-modal',
      targetHandle: 'in-open-create',
      edgeType: 'primary',
      label: '点击「新增规则」打开弹窗',
    },
    {
      transitionId: 'T02',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-create-modal',
      sourceHandle: 'trig-cancel-create',
      targetNodeId: 'n-rule-list',
      targetHandle: 'in-back-list',
      edgeType: 'recovery',
      label: '点击「取消」关闭返回列表',
    },
    {
      transitionId: 'T03',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-create-modal',
      sourceHandle: 'trig-mode-switch',
      targetNodeId: 'n-mode-branch',
      targetHandle: 'in-from-mode',
      edgeType: 'in_place',
      label: '切换生效模式联动展示',
    },
    {
      transitionId: 'T04',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-create-modal',
      sourceHandle: 'trig-adv-collapse',
      targetNodeId: 'n-adv-branch',
      targetHandle: 'in-from-collapse',
      edgeType: 'in_place',
      label: '原地展开高级选项',
    },
    {
      transitionId: 'T04B',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-create-modal',
      sourceHandle: 'evt-quota-check',
      targetNodeId: 'n-quota-block',
      targetHandle: 'in-from-quota',
      edgeType: 'error',
      label: '系统检测超配额上限拦截',
    },
    {
      transitionId: 'T05',
      canvasId: 'c-rule-config',
      sourceNodeId: 'n-create-modal',
      sourceHandle: 'trig-submit-approval',
      targetNodeId: 'n-ext-approval',
      targetHandle: 'in-from-submit',
      edgeType: 'external',
      label: '校验通过提交外部审批',
      isExternalTarget: true,
    },
    {
      transitionId: 'T06',
      canvasId: 'c-audit-detail',
      sourceNodeId: 'n-audit-page',
      sourceHandle: 'trig-reject-btn',
      targetNodeId: 'n-reject-dialog',
      targetHandle: 'in-open-reject',
      edgeType: 'error',
      label: '点击「驳回」填写原因',
    },
    {
      transitionId: 'T07',
      canvasId: 'c-audit-detail',
      sourceNodeId: 'n-reject-dialog',
      sourceHandle: 'trig-reject-cancel',
      targetNodeId: 'n-audit-page',
      targetHandle: 'in-cancel-reject',
      edgeType: 'recovery',
      label: '取消返回审核详情',
    },
  ],
  referenceImages: [
    { file: 'demo-existing-list.svg', status: 'bound', nodeIds: ['n-rule-list'] },
    { file: 'demo-existing-audit.svg', status: 'bound', nodeIds: ['n-audit-page'] },
  ],
  requiredQuotedCopy: [
    { id: 'Q01', text: '请填写完整的生效时间段。', scope: 'dev-note' },
    { id: 'Q02', text: '驳回原因不能为空。', scope: 'dev-note' },
  ],
};
