import type {ReactNode} from 'react';
import {t} from '../i18n';
import './context-tip.css';

export function ContextTip({children,onDismiss,action}:{children:ReactNode;onDismiss:()=>void;action?:ReactNode}){
 return <aside className="pp-context-tip" aria-label={t('onboarding.contextTip')}>
  <p>{children}</p>
  {action}
  <button className="pp-context-tip-close" type="button" aria-label={t('teacherIntro.close')} title={t('teacherIntro.close')} onClick={onDismiss}>×</button>
 </aside>;
}
