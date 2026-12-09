// A hint icon is decorative text, never an answer token or a URL.
export function validHintIcon(value:unknown):value is string{
 return typeof value==='string'&&value.length<=32&&/^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*)$/u.test(value);
}
