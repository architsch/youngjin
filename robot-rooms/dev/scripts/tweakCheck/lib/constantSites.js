// Lists the constants of a src file for the tweak check (see ../tweakCheck.js): every top-level `const` whose value
// holds number literals, with each literal's place in the file, so that it can be given another value in memory.
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const UPPER_CASE = /^[A-Z][A-Z0-9_]*$/;
// camelCase names that hold no setting: scratch objects and GPU resources.
const NOT_A_SETTING = /(Temp|Scratch|Uniform|Texture|Material|Geometry)$/;
const GENERATED_FILE_HEADER = "// THIS FILE IS AUTO-GENERATED";

function isFunctionLike(node)
{
    return ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node)
        || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) || ts.isClassExpression(node);
}

function unwrap(node)
{
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
        node = node.expression;
    return node;
}

// [{file, name, line, exported, written, arithmetic, literals: [{index, start, end, text, value, path}]}]. A function's body is logic
// and not a setting, so its numbers are left out, and so is whatever a camelCase name builds with `new`.
function listConstants(root, file)
{
    const full = path.join(root, file);
    const text = fs.readFileSync(full, "utf8");
    // A file the build writes is never tuned.
    if (text.startsWith(GENERATED_FILE_HEADER))
        return [];
    const source = ts.createSourceFile(full, text, ts.ScriptTarget.Latest, true,
        full.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const constants = [];
    for (const statement of source.statements)
    {
        if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const))
            continue;
        const exported = (statement.modifiers ?? []).some(m => m.kind == ts.SyntaxKind.ExportKeyword);
        for (const declaration of statement.declarationList.declarations)
        {
            const initializer = declaration.initializer;
            if (!ts.isIdentifier(declaration.name) || !initializer)
                continue;
            const name = declaration.name.text;
            const upperCase = UPPER_CASE.test(name);
            if (!upperCase && (NOT_A_SETTING.test(name) || ts.isNewExpression(unwrap(initializer))))
                continue;

            const literals = [];
            (function visit(node)
            {
                if (isFunctionLike(node) || (!upperCase && ts.isNewExpression(node)))
                    return;
                if (ts.isNumericLiteral(node))
                {
                    literals.push(describeLiteral(node, initializer, source, literals.length));
                    return;
                }
                ts.forEachChild(node, visit);
            })(initializer);
            if (literals.length == 0)
                continue;

            constants.push({
                file, name, exported,
                // Its value as the file writes it, spacing aside: what tells whether it has been changed since.
                written: initializer.getText(source).replace(/\s+/g, " "),
                line: source.getLineAndCharacterOfPosition(declaration.getStart(source)).line + 1,
                // One quantity written as a product or a ratio: its first number alone stands for it.
                arithmetic: ts.isBinaryExpression(unwrap(initializer)),
                literals,
            });
        }
    }
    return constants;
}

function describeLiteral(node, initializer, source, index)
{
    const negative = ts.isPrefixUnaryExpression(node.parent) && node.parent.operator == ts.SyntaxKind.MinusToken;
    // Where it stands within the value: the property names and array places on the way down to it.
    const steps = [];
    for (let at = node, up = node.parent; up && at != initializer; at = up, up = up.parent)
    {
        if (ts.isPropertyAssignment(up) && up.initializer == at)
            steps.unshift(up.name.getText(source));
        else if (ts.isArrayLiteralExpression(up))
            steps.unshift(String(up.elements.indexOf(at)));
    }
    const text = node.getText(source);
    return {
        index,
        start: node.getStart(source),
        end: node.getEnd(),
        text,
        value: Number(text.replace(/_/g, "")) * (negative ? -1 : 1),
        path: steps.join(".") || String(index),
    };
}

// The literal's text at another value (its sign, if any, stays in the file before it), or undefined where it has none:
// zero stays zero, and a whole number stays whole.
function tweakLiteral(literal, dir, factor)
{
    const value = literal.value;
    if (value == 0 || !isFinite(value))
        return undefined;
    const scale = dir == "up" ? factor : 1 / factor;
    let next;
    if (/^(0x[0-9a-f_]+|[0-9_]+)$/i.test(literal.text))
    {
        next = Math.round(value * scale);
        if (next == value)
            next = dir == "up" ? value + Math.sign(value) : value - Math.sign(value);
        if (next == 0)
            return undefined;
    }
    else
        next = Number((value * scale).toPrecision(6));
    const nextText = String(Math.abs(next));
    return nextText == literal.text ? undefined : nextText;
}

module.exports = { listConstants, tweakLiteral };
