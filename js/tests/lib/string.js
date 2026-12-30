// Conformance script: string. Prints one line per check. Compare with node: node string.js

function show(v, depth) {
  depth = depth || 0;
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  var t = typeof v;
  if (t === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (t === 'string') return '"' + v + '"';
  if (t === 'boolean' || t === 'bigint' || t === 'symbol') return String(v);
  if (t === 'function') return 'function ' + (v.name || '');
  if (depth > 3) return '...';
  if (Array.isArray(v)) {
    var parts = [];
    for (var i = 0; i < v.length; i++) parts.push(i in v ? show(v[i], depth + 1) : '<hole>');
    return '[' + parts.join(', ') + ']';
  }
  if (v instanceof Map) { var m = []; v.forEach(function (val, key) { m.push(show(key, depth + 1) + ' => ' + show(val, depth + 1)); }); return 'Map{' + m.join(', ') + '}'; }
  if (v instanceof Set) { var s = []; v.forEach(function (val) { s.push(show(val, depth + 1)); }); return 'Set{' + s.join(', ') + '}'; }
  if (v instanceof Date) return 'Date(' + v.getTime() + ')';
  if (v instanceof Error) return v.name + ': ' + v.message;
  var keys = Object.keys(v), o = [];
  for (var k = 0; k < keys.length; k++) o.push(keys[k] + ': ' + show(v[keys[k]], depth + 1));
  return '{' + o.join(', ') + '}';
}
function p(label, f) {
  var r;
  try { r = show(typeof f === 'function' ? f() : f); } catch (e) { r = 'throws ' + (e && e.name); }
  console.log(label + ' -> ' + r);
}

// String behaviour.
var s = 'Hello, Wörld! 😀';
p('length', s.length);
p('charAt', [s.charAt(1), s.charAt(100)]);
p('charCodeAt', [s.charCodeAt(0), s.charCodeAt(14), s.charCodeAt(15), s.charCodeAt(99)]);
p('codePointAt', [s.codePointAt(14), s.codePointAt(15)]);
p('at', [s.at(-1).length, s.at(0)]);
p('index', s[4]);
p('indexOf', [s.indexOf('o'), s.indexOf('o', 5), s.indexOf(''), s.indexOf('', 99), s.indexOf('zz')]);
p('lastIndexOf', [s.lastIndexOf('o'), s.lastIndexOf('o', 5), s.lastIndexOf(''), 'aaa'.lastIndexOf('a', -5)]);
p('includes', [s.includes('Wör'), s.includes('wör')]);
p('startsWith', [s.startsWith('Hell'), s.startsWith('ello', 1)]);
p('endsWith', [s.endsWith('😀'), s.endsWith('Hello', 5)]);
p('slice', [s.slice(7), s.slice(-3), s.slice(2, -2), s.slice(5, 2)]);
p('substring', [s.substring(5, 2), s.substring(-3, 2), s.substring(7)]);
p('substr', [s.substr(-4, 2), s.substr(1, 3)]);
p('toUpperCase', s.toUpperCase());
p('toLowerCase', 'ÀÉÎÕÜ ΣΑΣ İ'.toLowerCase());
p('upper special', 'straße ﬁ ǆ'.toUpperCase());
p('trim', ['  a b  '.trim(), '\u00a0\ufeffx\n'.trim(), ' x '.trimStart(), ' x '.trimEnd()]);
p('padStart', ['5'.padStart(3, '0'), 'abc'.padStart(6, '12'), 'abc'.padStart(2)]);
p('padEnd', ['5'.padEnd(3, '-'), 'x'.padEnd(4, 'ab')]);
p('repeat', ['ab'.repeat(3), 'x'.repeat(0)]);
p('repeat negative', function () { return 'x'.repeat(-1); });
p('split', ['a,b,,c'.split(','), 'abc'.split(''), 'a b c'.split(' ', 2), 'abc'.split(), ''.split(','), ''.split('')]);
p('split regex', ['a1b22c'.split(/\d+/), 'a1b2'.split(/(\d)/), 'test'.split(/(?:)/)]);
p('concat', 'a'.concat(1, null, [2, 3]));
p('replace string', 'aaa'.replace('a', 'b'));
p('replaceAll', 'a.a.a'.replaceAll('.', '-'));
p('replace regex g', 'x1y22z'.replace(/\d+/g, '#'));
p('replace patterns', 'John Smith'.replace(/(\w+)\s(\w+)/, '$2, $1 [$&] $$ $`'));
p('replace named', '2024-05-01'.replace(/(?<y>\d+)-(?<m>\d+)-(?<d>\d+)/, '$<d>.$<m>.$<y>'));
p('replace fn', 'a1b2'.replace(/\d/g, function (m, off, str) { return '[' + m + off + str.length + ']'; }));
p('replace empty regex', 'abc'.replace(/(?:)/g, '-'));
p('replace $0', 'abc'.replace('b', '$0'));
p('match', 'a1b22c333'.match(/\d+/g));
p('match no g', (function () { var m = 'xa1b'.match(/([a-z])(\d)/); return [m[0], m[1], m[2], m.index, m.input]; })());
p('match null', 'abc'.match(/\d/));
p('matchAll', Array.from('a1b2'.matchAll(/[a-z](\d)/g)).map(function (m) { return m[1] + '@' + m.index; }));
p('search', ['abc1'.search(/\d/), 'abc'.search('z')]);
p('regex lastIndex', (function () { var r = /a/g; var o = []; o.push(r.test('aa'), r.lastIndex, r.test('aa'), r.lastIndex, r.test('aa'), r.lastIndex); return o; })());
p('sticky', (function () { var r = /b/y; r.lastIndex = 1; return [r.test('abc'), r.lastIndex, r.test('abc')]; })());
p('regex source flags', [/a\/b/gi.source, /a/gimsuy.flags, new RegExp('').source, String(/x/g)]);
p('regex exec groups', (function () { var m = /(?<a>x)(y)?/.exec('zx'); return [m.index, m[1], m[2], m.groups.a, m.length]; })());
p('localeCompare basic', ['a'.localeCompare('b'), 'b'.localeCompare('a'), 'a'.localeCompare('a')]);
p('compare operators', ['a' < 'b', 'B' < 'a', 'abc' < 'abd', '10' < '9', 'é' > 'z']);
p('normalize', ['é'.normalize('NFD').length, 'e\u0301'.normalize('NFC').length, 'Ångström'.normalize('NFD').length]);
p('fromCharCode', String.fromCharCode(72, 105, 0x10000 + 65));
p('fromCodePoint', String.fromCodePoint(0x1F600, 65));
p('fromCodePoint invalid', function () { return String.fromCodePoint(-1); });
p('raw', String.raw`a\n${1 + 1}b`);
p('template', `x${1}y${'z'}${[1, 2]}${{}}`);
p('String()', [String(null), String(undefined), String(123), String(true), String([1, [2]]), String({}), String(Symbol('q'))]);
p('number to string', [String(0.1 + 0.2), String(1e21), String(1e-7), String(-0), String(123456789012345680000), String(2 ** 53 + 2)]);
p('toFixed', [(1.005).toFixed(2), (1.45).toFixed(1), (0.5).toFixed(0), (-1.5).toFixed(0), (1e21).toFixed(2), (123.456).toFixed(10)]);
p('toPrecision', [(123.456).toPrecision(4), (0.00001234).toPrecision(2), (1e21).toPrecision(3), (5).toPrecision(1)]);
p('toExponential', [(123456).toExponential(2), (0).toExponential(), (1.5e-10).toExponential(3)]);
p('toString radix', [(255).toString(16), (-255).toString(2), (0.5).toString(2), (3.75).toString(36), (1e21).toString(36)]);
p('Number()', [Number(''), Number(' 12 '), Number('0x1F'), Number('1e3'), Number('1_000'), Number('12px'), Number(null), Number(undefined), Number([]), Number(['7']), Number(true)]);
p('parseFloat', [parseFloat('3.14abc'), parseFloat('.5'), parseFloat('-.5e-3x'), parseFloat('Infinityx'), parseFloat('x1')]);
p('parseInt', [parseInt('08'), parseInt('0x1f'), parseInt('1f', 16), parseInt('z', 36), parseInt('  -12.9'), parseInt('9007199254740993'), parseInt('')]);
p('string iteration', Array.from('a😀b'));
p('string spread length', [...'a😀b'].length);
p('isWellFormed', ['ab'.isWellFormed(), '\uD800'.isWellFormed()]);
p('toWellFormed', '\uD800a'.toWellFormed().charCodeAt(0));
p('string object', [typeof new String('a'), new String('ab').length, Object('x') instanceof String]);
p('string immutability', (function () { var t = 'abc'; t[0] = 'z'; return t; })());
p('encodeURIComponent', encodeURIComponent('a b&c=d/é?😀'));
p('encodeURI', encodeURI('http://x.y/a b?c=d#é'));
p('decodeURIComponent', decodeURIComponent('a%20b%C3%A9'));
p('decodeURIComponent bad', function () { return decodeURIComponent('%E0%A4%A'); });
p('escape', typeof escape === 'function' ? escape('a b+é') : 'none');
p('string comparison eq', ['1' == 1, '' == 0, ' \n' == 0, 'a' === 'a', null == undefined, null == 0]);
p('string plus number', ['1' + 2, 1 + '2', '3' * '4', '10' / 4, '7' - 2, +'', +' 1 ', -'x']);
