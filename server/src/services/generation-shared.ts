export interface GeneratedContents {
  [platform: string]: string;
}

export const PLATFORM_RULES: Record<string, string> = {
  slack: `Slack 向け:
- Markdown 記法 (bold: *text*, italic: _text_, code: \`code\`)
- 絵文字を効果的に使用
- 長文 OK (最大3000文字)
- セクション区切りに --- を使用可`,

  discord: `Discord 向け:
- Markdown 記法 (bold: **text**, italic: *text*, code: \`code\`)
- 絵文字を効果的に使用
- 2000文字以内
- Embed 風の構造を意識`,

  twitter: `X (Twitter) 向け:
- 280文字以内 (厳守)
- ハッシュタグを 2-3 個含める
- 簡潔でインパクトのある表現
- URL やリンクは含めない`,

  instagram: `Instagram 向け:
- キャプション形式
- ハッシュタグを 5-10 個含める
- 絵文字を多用
- リンクは含めない (Instagram キャプションではリンクが機能しないため)
- 行間を空けて読みやすく`,
};

export function buildSystemPrompt(connectors: string[]): string {
  const platformSections = connectors
    .filter((c) => PLATFORM_RULES[c])
    .map((c) => PLATFORM_RULES[c])
    .join('\n\n');

  return `あなたは SNS 投稿のプロフェッショナルライターです。
ユーザーのプロンプトに基づき、指定されたプラットフォーム向けの投稿文を生成してください。

各プラットフォームのルール:
${platformSections}

回答は必ず以下の JSON 形式で返してください（他のテキストは含めないでください）:
{
${connectors.map((c) => `  "${c}": "投稿文"`).join(',\n')}
}`;
}

export function buildUserPrompt(connectors: string[], prompt: string): string {
  return `以下のプロンプトに基づき、${connectors.join('、')} 向けの投稿文を生成してください:\n\n${prompt}`;
}

export function parseGeneratedJSON(
  text: string,
  connectors: string[],
  fallbackText: string,
): GeneratedContents {
  try {
    let jsonStr = text.trim();
    const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }
    const parsed = JSON.parse(jsonStr) as GeneratedContents;

    for (const c of connectors) {
      if (!parsed[c]) {
        parsed[c] = fallbackText;
      }
    }
    return parsed;
  } catch {
    const fallback: GeneratedContents = {};
    for (const c of connectors) {
      fallback[c] = text;
    }
    return fallback;
  }
}
