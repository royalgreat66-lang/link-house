// Reads the "tools" and "folders" tables exported from Supabase (CSV or JSON).

export function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const src = text.replace(/^\uFEFF/, '');

    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (quoted) {
            if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
            else if (c === '"') quoted = false;
            else field += c;
        } else if (c === '"') {
            quoted = true;
        } else if (c === ',') {
            row.push(field); field = '';
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && src[i + 1] === '\n') i++;
            row.push(field); field = '';
            rows.push(row); row = [];
        } else {
            field += c;
        }
    }
    if (quoted) throw new Error('This file looks cut off. Please export it again.');
    if (field || row.length) { row.push(field); rows.push(row); }

    const [header, ...body] = rows.filter(r => r.some(v => v !== ''));
    if (!header) return [];
    const keys = header.map(h => h.trim());
    return body.map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

// Accepts real arrays, JSON arrays (["a","b"]), Postgres arrays ({a,"b, c"}) and comma lists.
export function parseList(value) {
    if (Array.isArray(value)) return value.map(String);
    const str = String(value ?? '').trim();
    if (!str || str === 'null') return [];
    if (str.startsWith('[')) {
        try {
            const parsed = JSON.parse(str);
            if (Array.isArray(parsed)) return parsed.map(String);
        } catch { /* not JSON, fall through */ }
    }
    const isPostgres = str.startsWith('{') && str.endsWith('}');
    const inner = isPostgres ? str.slice(1, -1) : str;
    const items = inner.match(/"(?:\\.|[^"\\])*"|[^,]+/g) || [];
    return items
        .map(s => s.trim())
        .map(s => (s.length > 1 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s))
        .filter(Boolean);
}

const isBlank = (v) => v === undefined || v === null || v === '' || v === 'null';
const toNumber = (v) => (isBlank(v) || isNaN(Number(v)) ? null : Number(v));

function toDate(v) {
    const d = new Date(v);
    return isBlank(v) || isNaN(d) ? new Date().toISOString() : d.toISOString();
}

export function readExportFile(text) {
    const trimmed = text.replace(/^\uFEFF/, '').trim();
    let rows;
    if (trimmed.startsWith('[')) {
        try { rows = JSON.parse(trimmed); } catch { throw new Error('This JSON file could not be read.'); }
    } else {
        rows = parseCSV(trimmed);
    }
    if (rows.length === 0) return { kind: 'empty', rows: [] };

    const first = rows[0];
    if (isBlank(first.id)) {
        throw new Error('This is not a Supabase table export (it has no "id" column).');
    }
    if ('url' in first) {
        return {
            kind: 'tools',
            rows: rows.filter(r => !isBlank(r.id) && !isBlank(r.url)).map(r => ({
                id: String(r.id),
                owner: String(r.user_id ?? ''),
                name: String(r.name ?? ''),
                url: String(r.url),
                description: String(r.description ?? ''),
                tags: parseList(r.tags),
                benefits: parseList(r.benefits),
                icon: isBlank(r.icon) ? '' : String(r.icon),
                source: isBlank(r.source) ? 'Manual' : String(r.source),
                folder_id: isBlank(r.folder_id) ? null : String(r.folder_id),
                position: toNumber(r.position),
                added_at: toDate(r.added_at)
            }))
        };
    }
    if ('name' in first) {
        return {
            kind: 'folders',
            rows: rows.filter(r => !isBlank(r.id)).map(r => ({
                id: String(r.id),
                owner: String(r.user_id ?? ''),
                name: String(r.name ?? ''),
                usage_count: toNumber(r.usage_count) || 0
            }))
        };
    }
    throw new Error('This file is not the "tools" or "folders" table.');
}

// A Supabase table export contains every account's rows, so split them by owner.
export function groupByOwner(tools, folders) {
    const owners = [...new Set([...tools, ...folders].map(r => r.owner))];
    return owners
        .map(owner => ({
            owner,
            tools: tools.filter(t => t.owner === owner),
            folders: folders.filter(f => f.owner === owner)
        }))
        .sort((a, b) => b.tools.length - a.tools.length);
}
