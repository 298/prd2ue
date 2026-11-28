import React from 'react';
import { Position } from '@xyflow/react';
import {
  AnnotatedScreenshot,
  ExternalRefCard,
  StateUnitCard,
  UeCardGroup,
  UeCardOption,
  UeCollapseBar,
  UeField,
  UeSection,
} from './UePrimitives';
import { FlowAnchor, TriggerWrap } from './FlowAnchor';

const createDemoScreenshotDataUrl = (title: string, actionLabel: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <rect width="960" height="540" fill="#f8fafc"/>
    <rect width="960" height="52" fill="#0f172a"/>
    <text x="24" y="32" fill="#ffffff" font-family="sans-serif" font-size="16" font-weight="600">${title}</text>
    <rect x="24" y="76" width="912" height="64" rx="8" fill="#ffffff" stroke="#e2e8f0"/>
    <rect x="44" y="94" width="200" height="28" rx="4" fill="#f1f5f9" stroke="#cbd5e1"/>
    <rect x="260" y="94" width="160" height="28" rx="4" fill="#f1f5f9" stroke="#cbd5e1"/>
    <rect x="780" y="94" width="132" height="28" rx="4" fill="#1677ff"/>
    <text x="846" y="113" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="13">${actionLabel}</text>
    <rect x="24" y="160" width="912" height="352" rx="8" fill="#ffffff" stroke="#e2e8f0"/>
    <rect x="24" y="160" width="912" height="40" fill="#f1f5f9"/>
    <text x="44" y="185" fill="#334155" font-family="sans-serif" font-size="13">规则名称</text>
    <text x="280" y="185" fill="#334155" font-family="sans-serif" font-size="13">生效模式</text>
    <text x="520" y="185" fill="#334155" font-family="sans-serif" font-size="13">当前状态</text>
    <text x="760" y="185" fill="#334155" font-family="sans-serif" font-size="13">操作</text>
    <line x1="24" y1="252" x2="936" y2="252" stroke="#e2e8f0"/>
    <text x="44" y="232" fill="#0f172a" font-family="sans-serif" font-size="13">工作日标准规则</text>
    <text x="280" y="232" fill="#0f172a" font-family="sans-serif" font-size="13">按时段生效</text>
    <text x="520" y="232" fill="#16a34a" font-family="sans-serif" font-size="13">已生效</text>
    <text x="760" y="232" fill="#1677ff" font-family="sans-serif" font-size="13">查看 / 编辑</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const LIST_IMG = createDemoScreenshotDataUrl('管理后台 · 规则列表（存量界面示意）', '新增规则');
const AUDIT_IMG = createDemoScreenshotDataUrl('管理后台 · 审核详情（存量界面示意）', '驳回');

/**
 * 同源参数化组件示例：默认态与派生状态共享同一套外框、分组标题、固定标签宽与排列方向。
 */
const RuleModeBlock: React.FC<{
  mode: 'default' | 'scheduled';
  withTrigger?: boolean;
}> = ({ mode, withTrigger = false }) => {
  const radioName = `rule-mode-${mode}-${withTrigger ? 'src' : 'card'}`;
  const modeRadio = (
    <div className="ue-radio-group" role="radiogroup" aria-label="生效模式">
      <label className="ue-radio-label">
        <input type="radio" name={radioName} value="default" checked={mode === 'default'} readOnly />
        <span>全天生效</span>
      </label>
      <label className="ue-radio-label">
        <input type="radio" name={radioName} value="scheduled" checked={mode === 'scheduled'} readOnly />
        <span>指定时段</span>
      </label>
    </div>
  );

  return (
    <UeSection title="生效规则" layout="stack" sharedBlock="rule-mode" variant={mode}>
      <UeField label="生效模式" required labelWidth="md">
        {withTrigger ? (
          <TriggerWrap handleId="trig-mode-switch" variant="in_place">
            {modeRadio}
          </TriggerWrap>
        ) : (
          modeRadio
        )}
      </UeField>
      {mode === 'scheduled' && (
        <UeField label="生效时段" required labelWidth="md">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="text" className="ue-input" value="09:00" readOnly style={{ width: 96 }} />
            <span>至</span>
            <input type="text" className="ue-input" value="18:00" readOnly style={{ width: 96 }} />
          </div>
        </UeField>
      )}
      <UeField label="自动续期" labelWidth="md">
        <button
          type="button"
          role="switch"
          aria-checked={mode === 'scheduled'}
          aria-label="自动续期"
          disabled={mode === 'default'}
          className={`ue-switch ${mode === 'scheduled' ? 'checked' : ''}`}
        >
          <span className="ue-switch-thumb" />
        </button>
      </UeField>
    </UeSection>
  );
};

export const renderDemoScreen = (screenKey: string): React.ReactNode => {
  switch (screenKey) {
    case 'rule-list-existing':
      return (
        <div className="screen-stack">
          <AnnotatedScreenshot
            src={LIST_IMG}
            alt="存量规则列表页原图"
            annotations={[
              {
                id: 'ann-add-btn',
                kind: 'add',
                label: '新增入口按钮',
                region: { top: '16%', left: '80%', width: '16%', height: '8%' },
                pillPosition: 'top',
                triggerHandleId: 'trig-new-rule',
                triggerVariant: 'primary',
              },
              {
                id: 'ann-filter-mod',
                kind: 'modify',
                label: '筛选区新增状态下拉',
                region: { top: '16%', left: '26%', width: '19%', height: '8%' },
                pillPosition: 'bottom',
              },
            ]}
          />
          <aside className="dev-note-card nodrag nopan" data-role="dev-note">
            <div className="dev-note-title">存量列表改造说明（非用户界面）</div>
            <ul className="dev-note-list">
              <li>复用既有规则列表页，仅保留原表列并新增「新增规则」入口按钮。</li>
              <li>点击列表行操作项沿用既有详情与编辑逻辑。</li>
            </ul>
          </aside>
        </div>
      );

    case 'create-rule-modal':
      return (
        <div className="screen-stack">
          <div className="product-ui-frame nodrag nopan" data-role="product-ui">
            <div className="pc-modal-header">
              <span>新增规则</span>
            </div>
            <div className="pc-modal-body">
              <UeSection title="基础信息" layout="2-col">
                <UeField label="规则名称" required labelWidth="md">
                  <input
                    type="text"
                    className="ue-input"
                    placeholder="请输入规则名称"
                    style={{ width: 180 }}
                  />
                </UeField>
                <UeField label="归属组织" labelWidth="md">
                  <span className="ue-readonly-val">默认组织</span>
                </UeField>
              </UeSection>

              <UeSection title="适用类型" layout="stack">
                <UeCardGroup label="适用类型" className="ue-card-group-row">
                  <UeCardOption selected={true} label="标准型" className="ue-radio-card active">
                    <div className="ue-radio-card-title">标准型</div>
                    <div className="ue-radio-card-sub">按常规参数执行</div>
                  </UeCardOption>
                  <UeCardOption selected={false} label="限定型" className="ue-radio-card">
                    <div className="ue-radio-card-title">限定型</div>
                    <div className="ue-radio-card-sub">按配额上限控制</div>
                  </UeCardOption>
                </UeCardGroup>
              </UeSection>

              <RuleModeBlock mode="default" withTrigger />

              <TriggerWrap handleId="trig-adv-collapse" variant="in_place" block>
                <UeCollapseBar title="高级选项" expanded={false} testId="demo-adv-collapse" />
              </TriggerWrap>

              <div style={{ marginTop: 8 }}>
                <FlowAnchor
                  kind="event"
                  handleId="evt-quota-check"
                  label="系统：保存前校验配额上限"
                  variant="error"
                />
              </div>
            </div>
            <div className="pc-modal-footer">
              <TriggerWrap handleId="trig-cancel-create" position={Position.Left} variant="recovery">
                <button type="button" className="ue-btn">
                  取消
                </button>
              </TriggerWrap>
              <TriggerWrap handleId="trig-submit-approval" position={Position.Right} variant="external">
                <button type="button" className="ue-btn ue-btn-primary">
                  提交审批
                </button>
              </TriggerWrap>
            </div>
          </div>
          <aside className="dev-note-card nodrag nopan" data-role="dev-note">
            <div className="dev-note-title">表单校验规则（非用户界面）</div>
            <ul className="dev-note-list">
              <li>名称必填，2–30 字；归属组织只读回显，不显示为禁用灰态。</li>
              <li>常规单字段校验报错：时段未填完整时在控件下方提示「请填写完整的生效时间段。」</li>
            </ul>
          </aside>
        </div>
      );

    case 'mode-state-branch':
      return (
        <div className="state-unit-list">
          <StateUnitCard
            index="①"
            title="生效模式默认态（全天生效）"
            isDefault
            triggerSource="trig-mode-switch"
            conditions={['前置条件：首次打开新增弹窗', '触发动作：默认选中「全天生效」']}
            devNotes={[
              '默认关闭自动续期且置灰禁用，仅选择「指定时段」后开放切换。',
              '与母图共用 RuleModeBlock 组件，保证外框、标题与标签宽完全一致。',
            ]}
          >
            <div className="product-ui-frame nodrag nopan" data-role="product-ui">
              <RuleModeBlock mode="default" />
            </div>
          </StateUnitCard>

          <StateUnitCard
            index="②"
            title="指定时段展开态"
            triggerSource="trig-mode-switch"
            conditions={['前置条件：位于新增/编辑弹窗', '触发动作：单选切换至「指定时段」']}
            devNotes={[
              '动态展开起止时间选择器，同时解锁「自动续期」开关。',
              '若未填写起止时间即提交，控件下方提示「请填写完整的生效时间段。」',
            ]}
          >
            <div className="product-ui-frame nodrag nopan" data-role="product-ui">
              <RuleModeBlock mode="scheduled" />
            </div>
          </StateUnitCard>
        </div>
      );

    case 'adv-state-branch':
      return (
        <div className="state-unit-list">
          <StateUnitCard
            index="①"
            title="高级选项默认展开态"
            isDefault
            triggerSource="trig-adv-collapse"
            conditions={['前置条件：位于新增弹窗', '触发动作：点击「高级选项」展开条']}
            devNotes={[
              '首次展开必须呈现真实默认关闭态，不得默认全开。',
              '开启白名单后才展示名单上传控件。',
            ]}
          >
            <div className="product-ui-frame nodrag nopan" data-role="product-ui">
              <UeCollapseBar title="高级选项" expanded={true} />
              <div style={{ padding: 12 }}>
                <UeSection title="高级限制" layout="stack">
                  <UeField label="启用白名单" labelWidth="md">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={false}
                      aria-label="启用白名单"
                      className="ue-switch"
                    >
                      <span className="ue-switch-thumb" />
                    </button>
                  </UeField>
                  <UeField label="开启前置提示" labelWidth="md">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={false}
                      aria-label="开启前置提示"
                      className="ue-switch"
                    >
                      <span className="ue-switch-thumb" />
                    </button>
                  </UeField>
                </UeSection>
              </div>
            </div>
          </StateUnitCard>
        </div>
      );

    case 'quota-block-dialog':
      return (
        <div className="screen-stack">
          <div className="product-ui-frame nodrag nopan" data-role="product-ui">
            <div className="pc-modal-header">
              <span>无法提交</span>
              <span className="ue-tag ue-tag-danger">配额已满</span>
            </div>
            <div className="pc-modal-body">
              <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.5 }}>
                当前组织生效规则数量已达配额上限，请停用旧规则或申请扩容后再提交。
              </div>
            </div>
            <div className="pc-modal-footer">
              <button type="button" className="ue-btn ue-btn-primary">
                我知道了
              </button>
            </div>
          </div>
          <aside className="dev-note-card nodrag nopan" data-role="dev-note">
            <div className="dev-note-title">系统拦截说明（非用户界面）</div>
            <ul className="dev-note-list">
              <li>由系统校验事件触发独立拦截弹窗，不清空用户已填表单草稿。</li>
            </ul>
          </aside>
        </div>
      );

    case 'ext-approval':
      return (
        <ExternalRefCard
          title="外部审批中心"
          description="提交成功后生成待审单据并流转至独立审批系统处理，本期不重画该系统内部页面。"
          devNotes={['保留单据号与操作人快照，审批结果通过异步回调写回当前系统状态。']}
        />
      );

    case 'audit-detail-existing':
      return (
        <div className="screen-stack">
          <AnnotatedScreenshot
            src={AUDIT_IMG}
            alt="存量审核详情页原图"
            annotations={[
              {
                id: 'ann-reject-btn',
                kind: 'modify',
                label: '驳回时必填原因',
                region: { top: '16%', left: '80%', width: '16%', height: '8%' },
                pillPosition: 'top',
                triggerHandleId: 'trig-reject-btn',
                triggerVariant: 'error',
              },
            ]}
            badges={[{ text: '待审核', tone: 'warning', top: '4%', left: '82%' }]}
          />
          <aside className="dev-note-card nodrag nopan" data-role="dev-note">
            <div className="dev-note-title">审核详情改造说明（非用户界面）</div>
            <ul className="dev-note-list">
              <li>复用既有审核详情页，点击「驳回」弹出驳回原因确认框。</li>
            </ul>
          </aside>
        </div>
      );

    case 'reject-dialog':
      return (
        <div className="screen-stack">
          <div className="product-ui-frame nodrag nopan" data-role="product-ui">
            <div className="pc-modal-header">
              <span>驳回原因</span>
              <span className="ue-tag ue-tag-danger">不可撤回</span>
            </div>
            <div className="pc-modal-body">
              <UeSection title="审核意见" layout="stack">
                <UeField label="驳回原因" required labelWidth="sm" alignTop>
                  <textarea className="ue-textarea" rows={3} placeholder="请输入具体驳回原因" />
                </UeField>
              </UeSection>
            </div>
            <div className="pc-modal-footer">
              <TriggerWrap handleId="trig-reject-cancel" position={Position.Left} variant="recovery">
                <button type="button" className="ue-btn">
                  取消
                </button>
              </TriggerWrap>
              <button type="button" className="ue-btn ue-btn-danger">
                确认驳回
              </button>
            </div>
          </div>
          <aside className="dev-note-card nodrag nopan" data-role="dev-note">
            <div className="dev-note-title">驳回校验说明（非用户界面）</div>
            <ul className="dev-note-list">
              <li>未填写驳回原因直接提交时，文本框下方提示「驳回原因不能为空。」</li>
            </ul>
          </aside>
        </div>
      );

    default:
      return null;
  }
};
