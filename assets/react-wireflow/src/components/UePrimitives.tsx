import React from 'react';
import { Position } from '@xyflow/react';
import { LAYOUT_TOKENS, type EdgeSemanticType } from '../data/wireflowModel';
import { SourceHandle, TriggerWrap } from './FlowAnchor';

/**
 * 1. <UeSection>: 表单分组容器，兼容 W3C region 语义树与缩放无关防塌陷校验
 */
export const UeSection: React.FC<{
  title: string;
  layout?: 'stack' | '2-col' | 'inline';
  sharedBlock?: string;
  variant?: string;
  children: React.ReactNode;
}> = ({ title, layout = 'stack', sharedBlock, variant, children }) => (
  <section
    className="form-section-card"
    aria-label={title}
    data-ue-layout={layout}
    data-shared-block={sharedBlock}
    data-variant={variant}
  >
    <h3 className="sec-title">{title}</h3>
    {children}
  </section>
);

/**
 * 2. <UeField>: 以 role="group" 统一承载标签语义，兼容各类 React 表单控件与只读值
 */
export const UeField: React.FC<{
  label: string;
  required?: boolean;
  labelWidth?: 'sm' | 'md' | 'lg';
  labelColTag?: 'primary' | 'secondary' | 'sub';
  alignTop?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({
  label,
  required = false,
  labelWidth = 'sm',
  labelColTag,
  alignTop = false,
  style,
  children,
}) => (
  <div
    className={`uf-row ${alignTop ? 'top' : ''}`}
    role="group"
    aria-label={required ? `${label}（必填）` : label}
    style={style}
  >
    <span className={`uf-lbl-${labelWidth}`} aria-hidden="true" data-label-col={labelColTag}>
      {required && (
        <>
          <span className="req-star">*</span>{' '}
        </>
      )}
      {label}
    </span>
    {children}
  </div>
);

/**
 * 3. <UeCardGroup> + <UeCardOption>: 卡片式单选，保留原生 radiogroup / radio 无障碍语义
 */
export const UeCardGroup: React.FC<{
  label: string;
  className?: string;
  children: React.ReactNode;
}> = ({ label, className = '', children }) => (
  <div role="radiogroup" aria-label={label} className={className}>
    {children}
  </div>
);

export const UeCardOption: React.FC<{
  selected: boolean;
  label: string;
  className?: string;
  children: React.ReactNode;
}> = ({ selected, label, className = '', children }) => (
  <div role="radio" aria-checked={selected} aria-label={label} className={className}>
    {children}
  </div>
);

/**
 * 4. <UeCollapseBar>: 同容器折叠开关条（原生 button + aria-expanded）
 */
export const UeCollapseBar: React.FC<{
  title: string;
  expanded: boolean;
  hint?: string;
  testId?: string;
}> = ({ title, expanded, hint, testId }) => (
  <button
    type="button"
    className="adv-collapse-bar ue-collapse-btn"
    aria-expanded={expanded}
    aria-label={title}
    data-testid={testId}
  >
    <span className="adv-bar-title">{title}</span>
    <span className="adv-toggle-link">{hint ?? (expanded ? '收起 ▴' : '展开 ▾')}</span>
  </button>
);

/**
 * 5. <AnnotatedScreenshot>: 存量系统真实原图 + 红删 / 蓝改 / 绿增三色标注
 * - 废除悬浮放大按钮与 Lightbox；.annot-box { pointer-events: none } 保障任意位置原生右键看高清原图；
 * - URL 带 ?grid=1 时显示 10% 校准刻度网格，供特写坐标校准使用。
 */
export interface ScreenshotAnnotation {
  id: string;
  kind: 'delete' | 'modify' | 'add' | 'note';
  label: string;
  region: { top: string; left?: string; right?: string; width?: string; height?: string };
  pillPosition?: 'top' | 'bottom';
  pillAlign?: 'left' | 'right';
  triggerHandleId?: string;
  triggerVariant?: EdgeSemanticType;
  triggers?: Array<{
    handleId: string;
    variant?: EdgeSemanticType;
    position?: Position;
    top?: string;
  }>;
  fakeButtonText?: string;
  maskBox?: boolean;
}

export interface ScreenshotBadge {
  text: string;
  tone: 'info' | 'warning' | 'success' | 'neutral';
  top: string;
  left: string;
}

const isGridModeEnabled = (): boolean => {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('grid') === '1';
};

export const AnnotatedScreenshot: React.FC<{
  src: string;
  alt: string;
  imgClassName?: string;
  wrapClassName?: string;
  annotations: ScreenshotAnnotation[];
  badges?: ScreenshotBadge[];
  pageBar?: string;
  children?: React.ReactNode;
}> = ({
  src,
  alt,
  imgClassName = 'ue-annot-img',
  wrapClassName = 'ue-annot-wrap',
  annotations,
  badges = [],
  pageBar,
  children,
}) => {
  const showGrid = isGridModeEnabled();

  const exportedAnnotations = annotations.map((a) => ({
    id: a.id,
    kind: a.kind,
    label: a.label,
    region: a.region,
    ...(a.triggerHandleId ? { triggerHandleId: a.triggerHandleId } : {}),
    ...(a.triggers?.length ? { triggers: a.triggers.map((t) => t.handleId) } : {}),
  }));

  return (
    <div
      className="product-ui-frame nodrag nopan"
      data-role="product-ui"
      data-render-mode="annotated-screenshot"
      data-ue-annotations={JSON.stringify(exportedAnnotations)}
      data-ue-badges={badges.length ? JSON.stringify(badges) : undefined}
    >
      {pageBar && <div className="pc-page-bar">{pageBar}</div>}
      <div className={wrapClassName}>
        <img src={src} alt={alt} className={imgClassName} />

        {showGrid && (
          <div className="ue-calibration-grid" aria-hidden="true">
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
              <React.Fragment key={pct}>
                <span className="ue-grid-h" style={{ top: `${pct}%` }}>
                  {pct}%
                </span>
                <span className="ue-grid-v" style={{ left: `${pct}%` }}>
                  {pct}%
                </span>
              </React.Fragment>
            ))}
          </div>
        )}

        {badges.map((b) => (
          <div
            key={`${b.text}-${b.top}-${b.left}`}
            className={`ue-corner-badge ${b.tone}`}
            style={{ top: b.top, left: b.left }}
          >
            {b.text}
          </div>
        ))}

        {annotations.map((ann) => {
          const kindClass =
            ann.kind === 'delete'
              ? 'red'
              : ann.kind === 'add'
                ? 'green'
                : 'blue';
          const pillPosClass = ann.pillPosition === 'bottom' ? 'bottom' : '';
          const pillAlignClass = ann.pillAlign === 'right' ? 'right' : '';
          const boxClass = ann.maskBox ? 'ue-hide-mask' : `annot-box ${kindClass}`;

          const pillEl = ann.maskBox ? (
            <span className="annot-pill red">{ann.label}</span>
          ) : (
            <span className={`annot-pill ${kindClass} ${pillPosClass} ${pillAlignClass}`}>
              {ann.label}
            </span>
          );

          const innerContent = ann.fakeButtonText ? (
            <>
              <span className="annot-fake-btn">{ann.fakeButtonText}</span>
              {pillEl}
            </>
          ) : (
            pillEl
          );

          return (
            <div
              key={ann.id}
              className={boxClass}
              data-annot-id={ann.id}
              data-annot-kind={ann.kind}
              style={{
                top: ann.region.top,
                left: ann.region.left,
                right: ann.region.right,
                width: ann.region.width,
                height: ann.region.height,
                ...(ann.fakeButtonText ? { padding: 2 } : {}),
              }}
            >
              {ann.triggers?.length ? (
                <div
                  className="wf-trigger-wrap block annot-trigger-layer"
                  data-trigger-for={ann.triggers.map((t) => t.handleId).join(' ')}
                  style={{ width: '100%', height: '100%', position: 'relative' }}
                >
                  {innerContent}
                  {ann.triggers.map((t) => (
                    <SourceHandle
                      key={t.handleId}
                      id={t.handleId}
                      position={t.position ?? Position.Right}
                      variant={t.variant ?? 'in_place'}
                      style={t.top ? { top: t.top } : undefined}
                    />
                  ))}
                </div>
              ) : ann.triggerHandleId ? (
                <TriggerWrap
                  handleId={ann.triggerHandleId}
                  variant={ann.triggerVariant ?? 'primary'}
                  className="annot-trigger-layer"
                  style={
                    ann.fakeButtonText
                      ? undefined
                      : { width: '100%', height: '100%', display: 'block' }
                  }
                >
                  {innerContent}
                </TriggerWrap>
              ) : (
                innerContent
              )}
            </div>
          );
        })}

        {children}
      </div>
    </div>
  );
};

/**
 * 6. <StateUnitCard>: 多状态独立区域标准卡片
 * - 双层状态卡头位于 [data-role="product-ui"] 之外；
 * - 1:1 专属开发便签按 uiWidth <= 720px 自动「左图右签」，> 720px「上图下签」；
 * - 通过 isDefault 标记 data-state="default"，通过 triggerSource 声明上游触发源 handleId。
 */
export const StateUnitCard: React.FC<{
  index: string;
  title: string;
  conditions: string[];
  devNotes: string[];
  devNoteTitle?: string;
  isDefault?: boolean;
  triggerSource?: string;
  layout?: 'auto' | 'side' | 'stack';
  uiWidth?: number;
  children: React.ReactNode;
}> = ({
  index,
  title,
  conditions,
  devNotes,
  devNoteTitle = '本状态说明（非用户界面）',
  isDefault = false,
  triggerSource,
  layout = 'auto',
  uiWidth = 660,
  children,
}) => {
  const useSide =
    layout === 'side' ||
    (layout === 'auto' && uiWidth <= LAYOUT_TOKENS.stateCardSideMaxWidth);

  return (
    <div
      className={`state-unit-card ${useSide ? 'layout-side' : 'layout-stack'}`}
      data-testid="state-unit-card"
      data-state-layout={useSide ? 'side' : 'stack'}
      data-state={isDefault ? 'default' : undefined}
      data-trigger-source={triggerSource}
    >
      <div className="state-unit-main">
        <div className="state-card-hdr" data-testid="state-card-hdr">
          <div className="state-hdr-main">
            {index}｜{title}
          </div>
          {conditions.length > 0 && (
            <div className="state-hdr-conds" data-testid="state-hdr-conds">
              {conditions.map((line, i) => (
                <div key={i} className="state-hdr-cond-line">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="state-unit-ui">{children}</div>
      </div>

      <aside className="dev-note-card state-unit-note nodrag nopan" data-role="dev-note">
        <div className="dev-note-title">{devNoteTitle}</div>
        <ul className="dev-note-list">
          {devNotes.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </aside>
    </div>
  );
};

/**
 * 外部系统 / 范围外终点卡片
 */
export const ExternalRefCard: React.FC<{
  title: string;
  description: string;
  devNotes?: string[];
}> = ({ title, description, devNotes = [] }) => (
  <div className="ext-ref-wrapper">
    <div className="ext-ref-card nodrag nopan" data-role="external-ref">
      <div className="ext-title">{title}</div>
      <div className="ext-desc">{description}</div>
    </div>
    {devNotes.length > 0 && (
      <aside className="dev-note-card nodrag nopan" data-role="dev-note">
        <div className="dev-note-title">外部去向说明（非用户界面）</div>
        <ul className="dev-note-list">
          {devNotes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </aside>
    )}
  </div>
);
