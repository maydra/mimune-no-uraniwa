// み言の音声を R2 から出す（読むだけ）。iPhone の再生に要る Range（206）に応え、オフライン保存の fetch 用に CORS を付ける。
export default {
    async fetch(req, env) {
        const h = new Headers({ 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' });
        if (req.method === 'OPTIONS') {
            h.set('Access-Control-Allow-Methods', 'GET, HEAD'); h.set('Access-Control-Allow-Headers', 'Range'); h.set('Access-Control-Max-Age', '86400');
            return new Response(null, { status: 204, headers: h });
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('405', { status: 405, headers: h });
        const u = new URL(req.url), key = u.pathname.slice(1);
        if (!/^[a-z0-9_]+\/\d+\/[a-z0-9-]+\.m4a$/i.test(key)) return new Response('404', { status: 404, headers: h });
        const head = await env.AUDIO.head(key);
        if (!head) return new Response('404', { status: 404, headers: h });
        h.set('Content-Type', 'audio/mp4'); h.set('ETag', head.httpEtag);
        h.set('Cache-Control', u.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
        const n = head.size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
        let s = 0, e = n - 1, status = 200;
        if (m && (m[1] || m[2])) {
            if (m[1]) { s = +m[1]; if (m[2]) e = Math.min(+m[2], n - 1); } else s = Math.max(0, n - +m[2]);
            if (s > e) { h.set('Content-Range', 'bytes */' + n); return new Response(null, { status: 416, headers: h }); }
            status = 206; h.set('Content-Range', `bytes ${s}-${e}/${n}`);
        }
        h.set('Content-Length', String(e - s + 1));
        if (req.method === 'HEAD') return new Response(null, { status, headers: h });
        const o = await env.AUDIO.get(key, { range: { offset: s, length: e - s + 1 }, onlyIf: { etagMatches: head.etag } });
        if (!o || !o.body) return new Response('404', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
        return new Response(o.body, { status, headers: h });
    }
};
