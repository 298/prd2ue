import React from 'react';
import { Handle, Position } from '@xyflow/react';
import { EDGE_STYLE_TOKENS, type EdgeSemanticType } from '../data/wireflowModel';

export interface HandleBinding {
  id: string;
  position?: Position;
  variant?: EdgeSemanticType;
  style?: React.CSSProperties;
}

/**
 * 控件级流转源锚点：直接挂在真实产品 UI 控件边缘，圆点颜色与 EDGE_STYLE_TOKENS 同源。
 */
export const SourceHandle: React.FC<{
  id: string;
  position?: Position;
  variant?: EdgeSemanticType;
  style?: React.CSSProperties;
}> = ({ id, position = Position.Right, variant = 'primary', style }) => {
  const color = EDGE_STYLE_TOKENS[variant].color;
  return (
    <Handle
      type="source"
      position={position}
      id={id}
      className={`wf-ctrl-handle ${variant}`}
      data-source-handle={id}
      data-edge-variant={variant}
      style={{
        backgroundColor: color,
        boxShadow: `0 0 0 1.5px ${color}`,
        ...style,
      }}
    />
  );
};

/**
 * 控件级出线包裹器：支持单出线（handleId）或同一控件多去向（handles）。
 */
export const TriggerWrap: React.FC<{
  handleId?: string;
  handles?: HandleBinding[];
  position?: Position;
  variant?: EdgeSemanticType;
  className?: string;
  style?: React.CSSProperties;
  handleStyle?: React.CSSProperties;
  block?: boolean;
  children: React.ReactNode;
}> = ({
  handleId,
  handles,
  position = Position.Right,
  variant = 'primary',
  className = '',
  style,
  handleStyle,
  block = false,
  children,
}) => {
  const resolvedHandles: HandleBinding[] =
    handles && handles.length > 0
      ? handles
      : handleId
        ? [{ id: handleId, position, variant, style: handleStyle }]
        : [];
  const triggerIds = resolvedHandles.map((h) => h.id).join(' ');

  return (
    <div
      className={`wf-trigger-wrap ${block ? 'block' : 'inline'} ${className}`}
      data-trigger-for={triggerIds}
      style={style}
    >
      {children}
      {resolvedHandles.map((h, idx) => {
        const defaultTop =
          resolvedHandles.length > 1
            ? `${Math.round(((idx + 1) / (resolvedHandles.length + 1)) * 100)}%`
            : undefined;
        return (
          <SourceHandle
            key={h.id}
            id={h.id}
            position={h.position ?? position}
            variant={h.variant ?? variant}
            style={{
              ...(defaultTop ? { top: defaultTop } : {}),
              ...h.style,
            }}
          />
        );
      })}
    </div>
  );
};

/**
 * 非用户点击的系统事件 / 系统判断锚点（不伪装成可点击按钮）。
 */
export const FlowAnchor: React.FC<{
  kind: 'event';
  handleId: string;
  label: string;
  position?: Position;
  variant?: EdgeSemanticType;
  className?: string;
}> = ({ kind, handleId, label, position = Position.Right, variant = 'in_place', className = '' }) => {
  const text = label.startsWith('系统：') ? label : `系统：${label}`;
  return (
    <div
      className={`wf-event-anchor ${className}`}
      data-trigger-for={handleId}
      data-anchor-kind={kind}
    >
      <span className="wf-event-anchor-badge">{text}</span>
      <SourceHandle id={handleId} position={position} variant={variant} />
    </div>
  );
};
