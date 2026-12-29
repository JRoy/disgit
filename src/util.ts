import {mdTruncate} from "./md-truncate";

function formatDetails(body: string, hideDetailsBody: boolean, url?: string): string {
    const summary = /^\s*<summary(?:\s[^>]*)?>(.*?)<\/summary\s*>/is.exec(body);
    const label = summary?.[1].replace(/<[^>]*>/g, '').trim() || 'Details';

    if (hideDetailsBody) {
        if (!url) {
            return `**${label}**`;
        }
        const linkText = label.replace(/\s+/g, ' ').replace(/[\\[\]]/g, '\\$&');
        const target = url.replaceAll('(', '%28').replaceAll(')', '%29');
        return `**[${linkText}](${target})**`;
    }

    // Keep nested sections inside the same spoiler.
    const content = body.slice(summary?.[0].length ?? 0)
        .replace(/<\/?details(?:\s[^>]*)?>|<\/summary\s*>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/\n\s*\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .trim();
    return content ? `**${label}**:\n ||${content}||` : `**${label}**`;
}

function convertDetailsToSpoilers(text: string, hideDetailsBody: boolean, url?: string): string {
    let result = '';
    let cursor = 0;
    let depth = 0;
    let opening: RegExpExecArray | undefined;

    // An inner </details> must not expose the rest of the outer body.
    for (const tag of text.matchAll(/<(\/?)details(?:\s[^<>]*)?>/gi)) {
        if (!tag[1]) {
            opening ??= tag;
            depth++;
            continue;
        }
        if (!opening) {
            continue;
        }
        depth--;
        if (depth > 0) {
            continue;
        }

        const body = text.slice(opening.index + opening[0].length, tag.index);
        result += text.slice(cursor, opening.index) + formatDetails(body, hideDetailsBody, url);
        cursor = tag.index + tag[0].length;
        opening = undefined;
    }
    return result + text.slice(cursor);
}

export function truncate(str: string, num: number, hideDetailsBody: boolean, detailsUrl?: string): string | null {
    if (str === null) {
        return null;
    }

    // Remove HTML comments
    str = str.replace(/<!--(?:.|\n|\r)*?-->[\n|\r]*/g, "");

    // Convert details/summary to Discord spoilers
    str = convertDetailsToSpoilers(str, hideDetailsBody, detailsUrl);

    if (str.length <= num) {
        return str;
    }

    let trimNum = num;
    let truncatedStr = mdTruncate(str, {limit: trimNum, ellipsis: true});

    // mdTruncate counts content characters only (ignoring formatting markers) and
    // appends an ellipsis, so the resulting string can exceed `num`. Shrink the
    // limit until the actual rendered length fits within `num`.
    while (truncatedStr.length > num && trimNum > 0) {
        trimNum -= 10;
        truncatedStr = mdTruncate(str, {limit: trimNum, ellipsis: true});
    }

    return truncatedStr;
}

export function shortCommit(hash: string): string {
    return hash.substring(0, 7);
}

export async function validateRequest(request: Request, secret: string): Promise<boolean> {
    const signatureHeader = request.headers.get("X-Hub-Signature-256")?.substring("sha256=".length);
    if (signatureHeader == null) {
        return false;
    }

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {
        name: "HMAC",
        hash: "SHA-256"
    }, false, ["verify"]);


    return crypto.subtle.verify("HMAC", key, encoder.encode(signatureHeader), await request.arrayBuffer())
}

export type Sender = {
    login: string;
    html_url: string;
    avatar_url: string;
}
