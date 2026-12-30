// Conformance script: promise. Prints one line per check. Compare with node: node promise.js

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

// Promise and job order. Everything prints through log() and the final line is written after all jobs.
var out = [];
function log(x) { out.push(x); }
log('sync start');
Promise.resolve(1).then(function (v) { log('then1 ' + v); return v + 1; }).then(function (v) { log('then2 ' + v); });
Promise.reject(new Error('boom')).catch(function (e) { log('catch ' + e.message); return 'r'; }).then(function (v) { log('after catch ' + v); });
new Promise(function (res) { log('executor sync'); res('ex'); res('ignored'); }).then(function (v) { log('executor value ' + v); });
new Promise(function () { throw new TypeError('in executor'); }).catch(function (e) { log('executor throw ' + e.name); });
Promise.resolve().then(function () { log('A1'); }).then(function () { log('A2'); }).then(function () { log('A3'); });
Promise.resolve().then(function () { log('B1'); }).then(function () { log('B2'); }).then(function () { log('B3'); });
var thenable = { then: function (r) { log('thenable then called'); r('tv'); } };
Promise.resolve(thenable).then(function (v) { log('thenable ' + v); });
var p1 = Promise.resolve('same');
log('resolve identity ' + (Promise.resolve(p1) === p1));
new Promise(function (r) { r(p1); }).then(function (v) { log('resolved with promise ' + v); });
Promise.all([1, Promise.resolve(2), new Promise(function (r) { r(3); })]).then(function (v) { log('all ' + v.join(',')); });
Promise.all([]).then(function (v) { log('all empty ' + v.length); });
Promise.all([Promise.resolve(1), Promise.reject('no')]).catch(function (e) { log('all reject ' + e); });
Promise.allSettled([Promise.resolve(1), Promise.reject('x')]).then(function (r) { log('allSettled ' + r.map(function (s) { return s.status + ':' + (s.value || s.reason); }).join(' ')); });
Promise.race([new Promise(function () { }), Promise.resolve('fast')]).then(function (v) { log('race ' + v); });
Promise.any([Promise.reject(1), Promise.resolve(2)]).then(function (v) { log('any ' + v); });
Promise.any([Promise.reject(1)]).catch(function (e) { log('any reject ' + e.constructor.name + ' ' + e.errors.join(',')); });
Promise.resolve('f').finally(function () { log('finally runs'); return 'ignored'; }).then(function (v) { log('finally passes ' + v); });
Promise.reject('fr').finally(function () { log('finally on reject'); }).catch(function (e) { log('finally keeps reason ' + e); });
async function af(x) { log('async body ' + x); await null; log('after await ' + x); return x * 2; }
af(1).then(function (v) { log('async result ' + v); });
af(2);
(async function () { try { await Promise.reject(new Error('aw')); } catch (e) { log('await catch ' + e.message); } finally { log('async finally'); } })();
(async function () { var v = await thenable; log('await thenable ' + v); })();
(async function () { for (var i = 0; i < 3; i++) { await i; log('loop ' + i); } })();
async function* gen() { yield 1; await null; yield 2; }
(async function () { var r = []; for await (var x of gen()) r.push(x); log('for await ' + r.join(',')); })();
queueMicrotask(function () { log('microtask'); });
setTimeout(function () { log('timeout 0'); Promise.resolve().then(function () { log('micro inside timeout'); }); }, 0);
setTimeout(function () { log('timeout 10'); }, 10);
setTimeout(function () { log('timeout 5'); }, 5);
setTimeout(function () { log('timeout 0 second'); }, 0);
p('withResolvers', typeof Promise.withResolvers);
var wr = typeof Promise.withResolvers === 'function' ? Promise.withResolvers() : null;
if (wr) { wr.promise.then(function (v) { log('withResolvers ' + v); }); wr.resolve('ok'); }
log('sync end');
setTimeout(function () { for (var i = 0; i < out.length; i++) console.log(i + ' ' + out[i]); }, 50);
