import { containsJapanese } from '@/domain/dateUtils';
import { cn } from '@/utils/cn';

interface JapaneseTextProps {
  text: string;
  className?: string;
  as?: 'span' | 'p' | 'div';
}

export function JapaneseText({ text, className, as = 'span' }: JapaneseTextProps) {
  const isJa = containsJapanese(text);
  const Tag = as;
  return (
    <Tag
      lang={isJa ? 'ja' : undefined}
      className={cn(isJa && 'font-ja', className)}
    >
      {text}
    </Tag>
  );
}
