import React, { useEffect, useMemo, useState } from 'react';
import {
  DEMO_WIREFLOW_MODEL,
  LAYOUT_TOKENS,
  exposeWireflowMeta,
  type WireflowProjectModel,
} from './data/wireflowModel';
import { WireflowCanvas } from './components/WireflowCanvas';
import { renderDemoScreen } from './components/DemoScreens';

export const WireflowAppShell: React.FC<{
  model: WireflowProjectModel;
  renderScreen: (screenKey: string) => React.ReactNode;
}> = ({ model, renderScreen }) => {
  const [sidebarWidth, setSidebarWidth] = useState<number>(LAYOUT_TOKENS.sidebarDefaultWidth);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [activeCanvasId, setActiveCanvasId] = useState<string>(model.canvases[0]?.canvasId ?? '');
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);
  const [resizeSeq, setResizeSeq] = useState(0);

  useEffect(() => {
    exposeWireflowMeta(model);
  }, [model]);

  const activeCanvas = useMemo(
    () => model.canvases.find((c) => c.canvasId === activeCanvasId) ?? model.canvases[0],
    [model.canvases, activeCanvasId]
  );

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.min(
        LAYOUT_TOKENS.sidebarMaxWidth,
        Math.max(LAYOUT_TOKENS.sidebarMinWidth, startW + (moveEvent.clientX - startX))
      );
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setResizeSeq((s) => s + 1);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="ue-shell">
      <aside className="ue-sidebar" style={{ width: sidebarWidth }} data-testid="left-sidebar">
        <div className="ue-sidebar-title">{model.projectTitle}</div>
        <div className="ue-sidebar-hint">
          按住标题栏可拖拽区域；单击连线或标签可跳至另一端；图片区右键可查看原图。
        </div>

        <nav className="ue-nav-tree" aria-label="交互稿章节目录">
          {model.groups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.groupId]);
            const groupCanvases = model.canvases.filter((c) => c.groupId === group.groupId);
            return (
              <div key={group.groupId} className="ue-nav-group" data-testid={`nav-group-${group.groupId}`}>
                <button
                  type="button"
                  className="ue-nav-group-btn"
                  aria-expanded={!isCollapsed}
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, [group.groupId]: !prev[group.groupId] }))
                  }
                >
                  <span className="ue-nav-caret">{isCollapsed ? '▸' : '▾'}</span>
                  <span>{group.name}</span>
                </button>

                {!isCollapsed &&
                  groupCanvases.map((canvas) => {
                    const isCanvasActive = canvas.canvasId === activeCanvasId;
                    const canvasFeatures = model.features.filter((f) => f.canvasId === canvas.canvasId);
                    return (
                      <div key={canvas.canvasId} className="ue-nav-canvas-block">
                        <button
                          type="button"
                          className={`ue-nav-canvas-btn ${isCanvasActive && !focusNodeId ? 'active' : ''}`}
                          data-testid={`nav-canvas-${canvas.canvasId}`}
                          onClick={() => {
                            setActiveCanvasId(canvas.canvasId);
                            setFocusNodeId(null);
                            setFocusSeq((s) => s + 1);
                          }}
                        >
                          {canvas.title}
                        </button>

                        <div className="ue-nav-feature-list">
                          {canvasFeatures.map((feat) => (
                            <button
                              key={feat.featureId}
                              type="button"
                              className={`ue-nav-feature-btn ${
                                isCanvasActive && focusNodeId === feat.anchorNodeId ? 'active' : ''
                              }`}
                              data-testid={`nav-feature-${feat.featureId}`}
                              onClick={() => {
                                setActiveCanvasId(canvas.canvasId);
                                setFocusNodeId(feat.anchorNodeId);
                                setFocusSeq((s) => s + 1);
                              }}
                            >
                              {feat.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </nav>
      </aside>

      <div
        className="ue-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整左侧目录宽度"
        onMouseDown={startResize}
        data-testid="sidebar-resizer"
      />

      <main className="ue-main">
        <header className="ue-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h5 className="ue-header-title">{activeCanvas?.title ?? model.projectTitle}</h5>
            <span className="ue-ver-badge">{model.version}</span>
          </div>
          <span className="ue-header-meta">单文件离线交付 · 内嵌 #ue-ai-manifest</span>
        </header>

        {activeCanvas && (
          <WireflowCanvas
            model={model}
            canvasId={activeCanvas.canvasId}
            focusNodeId={focusNodeId}
            focusSeq={focusSeq}
            resizeSeq={resizeSeq}
            renderScreen={renderScreen}
          />
        )}
      </main>
    </div>
  );
};

export const App: React.FC = () => (
  <WireflowAppShell model={DEMO_WIREFLOW_MODEL} renderScreen={renderDemoScreen} />
);

export default App;
