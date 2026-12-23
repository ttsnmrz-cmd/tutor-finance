import {inlineExchangeMarkdown} from '../exchange/inlineMarkdown.ts';

// Legacy v1 has no separate instruction field. Only infer a directive on
// its own line. Never wrap a passage, an inline gap or an author's accents.
const directive=/^\s*(?:proszę|przeczytaj|posłuchaj|zaznacz|wybierz|uzupełnij|read|listen|choose|select|complete|fill|match|ответьте|прочитайте|прослушайте|выберите|заполните)\s/iu;

export function diagnosticPromptHtml(text:string, inferInstruction=true) {
  const first=text.split(/[\r\n]/,1)[0].trimEnd();
  const emphasize=inferInstruction && directive.test(first) && !/\*|_{2,}/.test(first);
  const source=emphasize ? first.replace(/^(\s*)(.+)$/u,'$1**$2**')+text.slice(first.length) : text;
  return inlineExchangeMarkdown(source,'emphasis')?.html;
}
