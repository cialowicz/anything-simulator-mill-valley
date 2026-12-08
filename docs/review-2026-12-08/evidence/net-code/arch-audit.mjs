import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/package.json');
const ts = require('typescript');

const ROOT = '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley';
const SRC = join(ROOT, 'src');
const SERVER = join(ROOT, 'server');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ts') && !p.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

const files = [...walk(SRC), ...walk(SERVER)].sort();
const fileSet = new Set(files);

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), spec);
  const candidates = [
    base,
    base + '.ts',
    base.replace(/\.js$/, '.ts'),
    join(base, 'index.ts'),
  ];
  for (const c of candidates) if (fileSet.has(c)) return c;
  return null;
}

const nodes = new Map();
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  const lines = text.split('\n').length;
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
  const imports = new Set();
  const valueImports = new Set();
  const typeImports = new Set();
  let exportedSymbols = 0;
  let totalTopSymbols = 0;
  let functions = 0;
  let classes = 0;
  let interfaces = 0;
  let maxFuncLines = 0;
  let maxFuncName = '';

  function countFunc(node, name) {
    const start = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line;
    const len = end - start + 1;
    if (len > maxFuncLines) {
      maxFuncLines = len;
      maxFuncName = name;
    }
  }

  for (const stmt of sf.statements) {
    const isExport = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const target = resolveImport(f, stmt.moduleSpecifier.text);
      if (target) {
        imports.add(target);
        const isTypeOnly = stmt.importClause?.isTypeOnly ||
          (stmt.importClause?.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings) &&
           stmt.importClause.namedBindings.elements.length > 0 &&
           stmt.importClause.namedBindings.elements.every((e) => e.isTypeOnly) &&
           !stmt.importClause.name);
        if (isTypeOnly) typeImports.add(target);
        else valueImports.add(target);
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const target = resolveImport(f, stmt.moduleSpecifier.text);
      if (target) {
        imports.add(target);
        if (stmt.isTypeOnly) typeImports.add(target);
        else valueImports.add(target);
      }
    } else if (ts.isFunctionDeclaration(stmt)) {
      totalTopSymbols++;
      functions++;
      if (isExport) exportedSymbols++;
      countFunc(stmt, stmt.name?.text ?? '<anon>');
    } else if (ts.isClassDeclaration(stmt)) {
      totalTopSymbols++;
      classes++;
      if (isExport) exportedSymbols++;
      for (const m of stmt.members) {
        if ((ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m)) && m.body) {
          functions++;
          const mname = ts.isConstructorDeclaration(m) ? `${stmt.name?.text ?? ''}.constructor` : `${stmt.name?.text ?? ''}.${m.name?.getText(sf) ?? ''}`;
          countFunc(m, mname);
        }
      }
    } else if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) {
      totalTopSymbols++;
      interfaces++;
      if (isExport) exportedSymbols++;
    } else if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) {
        totalTopSymbols++;
        if (isExport) exportedSymbols++;
        if (d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) {
          functions++;
          countFunc(d.initializer, d.name.getText(sf));
        }
      }
    }
  }

  nodes.set(f, {
    rel: relative(ROOT, f),
    lines,
    imports: [...imports],
    valueImports: [...valueImports],
    typeImports: [...typeImports],
    fanOut: imports.size,
    valFanOut: valueImports.size,
    fanIn: 0,
    valFanIn: 0,
    exportedSymbols,
    totalTopSymbols,
    functions,
    classes,
    interfaces,
    maxFuncLines,
    maxFuncName,
  });
}

for (const n of nodes.values()) {
  for (const dep of n.imports) nodes.get(dep).fanIn++;
  for (const dep of n.valueImports) nodes.get(dep).valFanIn++;
}

// Tarjan SCC on all imports and on value-only imports
function findSCCs(edgeKey) {
  let idx = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];

  function strongconnect(v) {
    indices.set(v, idx);
    lowlink.set(v, idx);
    idx++;
    stack.push(v);
    onStack.add(v);
    for (const w of nodes.get(v)[edgeKey]) {
      if (!indices.has(w)) {
        strongconnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }
    if (lowlink.get(v) === indices.get(v)) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.push(nodes.get(w).rel);
      } while (w !== v);
      if (comp.length > 1) sccs.push(comp.sort());
    }
  }

  for (const v of nodes.keys()) if (!indices.has(v)) strongconnect(v);
  return sccs;
}

const allCycles = findSCCs('imports');
const valueCycles = findSCCs('valueImports');

// Git churn over last 200 commits
const gitOut = execSync('git log -n 200 --numstat --format="COMMIT|%H|%s"', { cwd: ROOT, maxBuffer: 20 * 1024 * 1024 }).toString();
const churn = new Map(); // rel -> { commits, added, deleted, fixCommits, fixMsgs }
const fixRegex = /\b(fix|fixed|fixes|bug|revert|broken|crash|stuck|steady|prevent|flicker|leak|race|guard|clamp|avoid|keep .* off|stop .* from)\b/i;

let curHash = '';
let curSubj = '';
let curIsFix = false;
for (const line of gitOut.split('\n')) {
  if (line.startsWith('COMMIT|')) {
    const [, h, ...rest] = line.split('|');
    curHash = h;
    curSubj = rest.join('|');
    curIsFix = fixRegex.test(curSubj);
  } else if (line.trim()) {
    const parts = line.split('\t');
    if (parts.length === 3) {
      const [a, d, path] = parts;
      if (!path.startsWith('src/') && !path.startsWith('server/')) continue;
      const add = a === '-' ? 0 : parseInt(a, 10);
      const del = d === '-' ? 0 : parseInt(d, 10);
      let c = churn.get(path);
      if (!c) churn.set(path, (c = { commits: 0, added: 0, deleted: 0, fixCommits: 0, fixMsgs: [] }));
      c.commits++;
      c.added += add;
      c.deleted += del;
      if (curIsFix) {
        c.fixCommits++;
        if (c.fixMsgs.length < 5) c.fixMsgs.push(`${curHash.slice(0, 7)} ${curSubj}`);
      }
    }
  }
}

// Also compute module directory stats
const dirStats = new Map();
let totalLoc = 0;
for (const n of nodes.values()) {
  totalLoc += n.lines;
  const d = n.rel.split('/').slice(0, 2).join('/');
  const cur = dirStats.get(d) ?? { files: 0, loc: 0 };
  cur.files++;
  cur.loc += n.lines;
  dirStats.set(d, cur);
}

console.log(`=== CODEBASE SUMMARY ===`);
console.log(`Total TS files (src+server): ${nodes.size}, Total LOC: ${totalLoc}`);
console.log(`Directory breakdown:`, Object.fromEntries([...dirStats.entries()].sort((a, b) => b[1].loc - a[1].loc)));

console.log(`\n=== CIRCULAR DEPENDENCIES (ALL IMPORTS: ${allCycles.length}) ===`);
for (const c of allCycles) console.log(`  SCC(${c.length}): ${c.join(' <-> ')}`);

console.log(`\n=== CIRCULAR DEPENDENCIES (RUNTIME VALUE IMPORTS: ${valueCycles.length}) ===`);
for (const c of valueCycles) console.log(`  SCC(${c.length}): ${c.join(' <-> ')}`);

const list = [...nodes.values()].map((n) => ({
  ...n,
  ...(churn.get(n.rel) ?? { commits: 0, added: 0, deleted: 0, fixCommits: 0, fixMsgs: [] }),
}));

console.log(`\n=== TOP 15 BY LOC ===`);
for (const n of [...list].sort((a, b) => b.lines - a.lines).slice(0, 15)) {
  console.log(`${n.rel.padEnd(42)} LOC=${String(n.lines).padStart(4)} syms=${String(n.totalTopSymbols).padStart(3)}(exp:${n.exportedSymbols}) fanIn=${String(n.fanIn).padStart(2)} fanOut=${String(n.fanOut).padStart(2)} maxFn=${n.maxFuncLines}L(${n.maxFuncName}) commits200=${n.commits} fixes=${n.fixCommits}`);
}

console.log(`\n=== TOP 15 BY FAN-IN ===`);
for (const n of [...list].sort((a, b) => b.fanIn - a.fanIn).slice(0, 15)) {
  console.log(`${n.rel.padEnd(42)} fanIn=${String(n.fanIn).padStart(3)}(val:${n.valFanIn}) fanOut=${String(n.fanOut).padStart(2)} LOC=${String(n.lines).padStart(4)} commits200=${n.commits} fixes=${n.fixCommits}`);
}

console.log(`\n=== TOP 15 BY FAN-OUT ===`);
for (const n of [...list].sort((a, b) => b.fanOut - a.fanOut).slice(0, 15)) {
  console.log(`${n.rel.padEnd(42)} fanOut=${String(n.fanOut).padStart(3)}(val:${n.valFanOut}) fanIn=${String(n.fanIn).padStart(2)} LOC=${String(n.lines).padStart(4)} commits200=${n.commits} fixes=${n.fixCommits}`);
}

console.log(`\n=== TOP 20 BY GIT CHURN (LAST 200 COMMITS) ===`);
for (const n of [...list].sort((a, b) => b.commits - a.commits).slice(0, 20)) {
  console.log(`${n.rel.padEnd(42)} commits=${String(n.commits).padStart(3)} fixes=${String(n.fixCommits).padStart(2)} +${n.added}/-${n.deleted} LOC=${n.lines} fanIn=${n.fanIn} fanOut=${n.fanOut}`);
}

console.log(`\n=== TOP 15 BY FIX/BUG COMMITS (LAST 200 COMMITS) ===`);
for (const n of [...list].sort((a, b) => b.fixCommits - a.fixCommits || b.commits - a.commits).slice(0, 15)) {
  console.log(`${n.rel.padEnd(42)} fixes=${String(n.fixCommits).padStart(2)}/${n.commits} LOC=${n.lines} | ${n.fixMsgs.slice(0, 2).join(' ; ')}`);
}

// Check cross-layer violations: e.g., gameplay importing engine or playcanvas, physics importing gameplay/engine, net importing engine/playcanvas
console.log(`\n=== CROSS-LAYER IMPORT CHECK ===`);
for (const n of nodes.values()) {
  const layer = n.rel.split('/')[1];
  for (const dep of n.imports) {
    const depRel = nodes.get(dep).rel;
    const depLayer = depRel.split('/')[1];
    const isType = !n.valueImports.includes(dep);
    if ((layer === 'physics' && depLayer !== 'physics') ||
        (layer === 'gameplay' && depLayer === 'engine') ||
        (layer === 'world' && (depLayer === 'engine' || depLayer === 'gameplay')) ||
        (layer === 'net' && depLayer === 'engine')) {
      console.log(`  [${isType ? 'type' : 'VALUE'}] ${n.rel} -> ${depRel}`);
    }
  }
}
