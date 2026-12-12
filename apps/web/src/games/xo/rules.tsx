import type { XoRules } from '@tangwong/games';
import { MatchFields } from '../board/MatchFields';
import type { RulesFormProps } from '../kit';

export { matchLines as xoLines, matchSummary as xoSummary } from '../board/MatchFields';

export function XoForm(props: RulesFormProps<XoRules>) {
  return <MatchFields {...props} times={[10, 15, 30, 60]} timeoutHint="หมดเวลาแล้วระบบลงช่องว่างแรกให้" />;
}
