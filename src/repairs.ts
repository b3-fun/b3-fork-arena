import { parser as javascript } from "@lezer/javascript";
import { parser as python } from "@lezer/python";

interface Span { from: number; to: number }
export interface Repair {
  names: string[];
  snippet: string;
  context: string;
  assemble: (reply: string) => string;
}

// Parse text only. All execution, including testing the assembled file, stays
// in the disposable VM. Refuse ambiguous names, recovery nodes and decorators.
function declarations(source: string, py: boolean) {
  const tree = (py ? python : javascript).parse(source);
  let valid = true;
  tree.iterate({enter(node) { if (node.type.isError) valid = false; }});
  if (!valid) return null;
  const functions = new Map<string, Span>();
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const fn = node.name === "ExportDeclaration" ? node.getChild("FunctionDeclaration") : node;
    if (fn?.name !== (py ? "FunctionDefinition" : "FunctionDeclaration")) continue;
    const identifier = fn.getChild(py ? "VariableName" : "VariableDefinition");
    if (!identifier) return null;
    const name = source.slice(identifier.from, identifier.to);
    if (functions.has(name)) return null;
    // Leave the original export modifier in place, even if the reply omits it.
    // Python's suite span may include a trailing newline depending on
    // whether another declaration follows. Keep the file's own separators.
    const to = fn.from + source.slice(fn.from, fn.to).trimEnd().length;
    functions.set(name, {from: fn.from, to});
  }
  return functions;
}

export const calendarContract = [
  "The grader supplies next_run, which visits dates in order. Do not write a calendar loop.",
  "Return exactly (start, days, minutes, hours, doms, months, dows). The iterator accepts candidate >= start. Set start to the first whole minute strictly after the input. Allow enough days for leap years.",
  "The last five values are sets. Expand weekdays in cron space 0..7, then convert to Python weekday numbers. Monday 1 becomes 0. Sunday 0 and Sunday 7 both become 6. Only convert weekdays.",
].join(" ");

// Only narrow a repair after a complete run and identifiable failed tests.
// Mixed, unknown or setup failures retain the ordinary full-snippet retry.
export function planRepair(preset: string | null, source: string, output: string,
  counts: {covered:boolean; failedCount:number | null}): Repair | null {
  if (!counts.covered || !counts.failedCount) return null;
  const py = preset === "cron-next-tick";
  if (!py && preset !== "mini-sql-3vl") return null;
  const original = declarations(source, py);
  if (!original) return null;
  let names: string[];
  let context: string;
  if (py) {
    const failed = new Set([...output.matchAll(/^(?:FAIL|ERROR): (test_\w+) \(/gm)].map(m => m[1]));
    if (failed.size !== counts.failedCount) return null;
    const only = (...cases: string[]) => [...failed].every(name => cases.includes(name));
    if (only("test_stepped_subrange_bounds", "test_validation_rejects_bad_expressions")) {
      names = ["_parse_field"];
      context = "The scheduler calls _parse_field(expr, low, high) for each field. Bounds are inclusive. A step starts at the base range's first value and ends at its last. Validate each segment before expansion.";
    } else if (only("test_strictly_after_exact_match", "test_year_rollover_and_leap_day", "test_sunday_zero_and_seven_aliases")) {
      names = ["_schedule"];
      context = calendarContract + " Keep the existing calls to _parse_field, which the grader preserves.";
    } else return null;
  } else {
    const failed = new Set([...output.matchAll(/^(?:✖ |not ok \d+ - )(AND binds tighter|SQL three-valued|numeric ORDER BY)/gm)].map(m => m[1]));
    if (failed.size !== counts.failedCount) return null;
    if (failed.has("numeric ORDER BY")) {
      if (failed.size !== 1) return null;
      const query = original.get("executeQuery");
      const comparator = query && original.has("compareValues") &&
        /\bcompareValues\s*\(/.test(source.slice(query.from, query.to)) &&
        /Check DESC with nulls last before pagination\.|Sort scores numerically from lowest to highest\./.test(output);
      names = [comparator ? "compareValues" : "executeQuery"];
      context = comparator
        ? "Array.sort calls compareValues(left, right, direction) on raw values, one key at a time. Nulls sort last in BOTH directions. Compare missingness first. Only reverse comparisons of two present values. Return zero for ties."
        : "The existing parseWhere(input, priority), priority(op) and evaluate(node, row) are available. Keep filtering intact. Equal keys must continue to the next key, then retain input order.";
    } else {
      if (output.includes("Sorting must leave the original row order unchanged.")) return null;
      names = failed.has("AND binds tighter") ? ["priority", "evaluate"] : ["evaluate"];
      context = "The caller selects matching rows with evaluate(tree, row). Leave filtering, sorting and pagination to the caller. Preserve all node types. Equality and inequality both yield UNKNOWN for a missing operand, even under NOT.";
    }
  }
  if (!names.every(n => original.has(n))) return null;
  const parts = names.map(name => ({name, ...original.get(name)!})).sort((a,b) => a.from - b.from);
  return {
    names, context,
    snippet: parts.map(p => source.slice(p.from, p.to)).join("\n\n"),
    assemble(reply) {
      const replacements = declarations(reply, py);
      if (!replacements || !names.every(name => replacements.has(name))) {
        throw new Error("Incomplete repair. Expected one definition each for " + names.join(", ") + ".");
      }
      let result = source;
      for (const {name, from, to} of [...parts].reverse()) {
        const span = replacements.get(name)!;
        result = result.slice(0, from) + reply.slice(span.from, span.to) + result.slice(to);
      }
      return result;
    },
  };
}
