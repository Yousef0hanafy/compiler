import type { Program, Statement, Expression, Block, Span, ValueType } from "../ast/nodes.ts";

export type DiagnosticCode =
  | "UNDECLARED_VARIABLE" | "DUPLICATE_DECLARATION"
  | "TYPE_MISMATCH" | "INVALID_OPERAND" | "INVALID_CONDITION";

export interface Diagnostic {
  code: DiagnosticCode;
  message: string;
  span: Span;
}
export interface SymbolEntry {
  id: string;
  name: string;
  type: ValueType;
  scopeId: string;
  declaration: Span;
}
export interface ScopeInfo {
  id: string;
  parentId: string | null;
  label: string;
  span: Span;
}
export interface SymbolReference {
  symbolId: string;
  kind: "read" | "write";
  span: Span;
}
export interface SemanticResult {
  valid: boolean;
  diagnostics: Diagnostic[];
  symbols: SymbolEntry[];
  scopes: ScopeInfo[];
  references: SymbolReference[];
  expressionTypes: { span: Span; kind: Expression["kind"]; type: ValueType }[];
}

interface Scope {
  info: ScopeInfo;
  bindings: Map<string, SymbolEntry>;
  parent: Scope | null;
}
const arithmetic = new Set(["+", "-", "*", "/", "%"]);
const relational = new Set(["<", "<=", ">", ">="]);
const logical = new Set(["&&", "||"]);
const equality = new Set(["==", "!="]);

export function analyzeSemantics(program: Program): SemanticResult {
  const diagnostics: Diagnostic[] = [];
  const symbols: SymbolEntry[] = [];
  const scopes: ScopeInfo[] = [];
  const references: SymbolReference[] = [];
  const expressionTypes: SemanticResult["expressionTypes"] = [];

  function report(code: DiagnosticCode, message: string, span: Span): void {
    diagnostics.push({ code, message, span });
  }
  function newScope(parent: Scope | null, label: string, span: Span): Scope {
    const info = { id: "scope" + scopes.length, parentId: parent?.info.id ?? null, label, span };
    scopes.push(info);
    return { info, bindings: new Map(), parent };
  }
  function resolve(name: string, scope: Scope): SymbolEntry | undefined {
    for (let current: Scope | null = scope; current; current = current.parent) {
      const symbol = current.bindings.get(name);
      if (symbol) return symbol;
    }
    return undefined;
  }
  function use(name: string, span: Span, scope: Scope, kind: SymbolReference["kind"]): SymbolEntry | undefined {
    const symbol = resolve(name, scope);
    if (!symbol) {
      report("UNDECLARED_VARIABLE", `Variable '${name}' is not declared in this scope.`, span);
    } else references.push({ symbolId: symbol.id, kind, span });
    return symbol;
  }
  function checkExpression(node: Expression, scope: Scope): ValueType | undefined {
    const type = infer(node, scope);
    if (type) expressionTypes.push({ span: node.span, kind: node.kind, type });
    return type;
  }
  function infer(node: Expression, scope: Scope): ValueType | undefined {
    switch (node.kind) {
      case "IntegerLiteral": return "int";
      case "BooleanLiteral": return "bool";
      case "Identifier": return use(node.name, node.span, scope, "read")?.type;
      case "UnaryExpression": {
        const expected = node.operator === "!" ? "bool" : "int";
        const operand = checkExpression(node.operand, scope);
        if (!operand) return undefined;
        if (operand !== expected) {
          report("INVALID_OPERAND", `Operator '${node.operator}' requires ${expected}, got ${operand}.`, node.operand.span);
          return undefined;
        }
        return expected;
      }
      case "BinaryExpression": {
        const left = checkExpression(node.left, scope);
        const right = checkExpression(node.right, scope);
        const op = node.operator;
        if (equality.has(op)) {
          if (!left || !right) return undefined;
          if (left !== right) {
            report("INVALID_OPERAND", `Operator '${op}' requires matching types, got ${left} and ${right}.`, node.span);
            return undefined;
          }
          return "bool";
        }
        const expected: ValueType = logical.has(op) ? "bool" : "int";
        let valid = Boolean(left && right);
        if (left && left !== expected) {
          report("INVALID_OPERAND", `Left operand of '${op}' requires ${expected}, got ${left}.`, node.left.span);
          valid = false;
        }
        if (right && right !== expected) {
          report("INVALID_OPERAND", `Right operand of '${op}' requires ${expected}, got ${right}.`, node.right.span);
          valid = false;
        }
        if (!valid) return undefined;
        if (arithmetic.has(op)) return "int";
        if (relational.has(op) || logical.has(op)) return "bool";
        throw new Error("Unsupported binary operator: " + op);
      }
    }
  }
  function condition(node: Expression, scope: Scope): void {
    const type = checkExpression(node, scope);
    if (type && type !== "bool") {
      report("INVALID_CONDITION", `Condition must be bool, got ${type}.`, node.span);
    }
  }
  function checkBlock(node: Block, parent: Scope, label: string): void {
    const scope = newScope(parent, label, node.span);
    node.statements.forEach(stmt => checkStatement(stmt, scope));
  }
  function checkStatement(node: Statement, scope: Scope): void {
    switch (node.kind) {
      case "Declaration": {
        // Binding starts after the initializer: no accidental self-reference.
        // An inner declaration may read a same-named outer binding.
        const initializerType = checkExpression(node.initializer, scope);
        if (initializerType && initializerType !== node.valueType) {
          report("TYPE_MISMATCH", `Cannot initialize '${node.name}' of type ${node.valueType} with ${initializerType}.`, node.initializer.span);
        }
        if (scope.bindings.has(node.name)) {
          report("DUPLICATE_DECLARATION", `Variable '${node.name}' is already declared in this scope.`, node.nameSpan);
        } else {
          const symbol = { id: "v" + symbols.length, name: node.name, type: node.valueType, scopeId: scope.info.id, declaration: node.nameSpan };
          scope.bindings.set(node.name, symbol);
          symbols.push(symbol);
        }
        break;
      }
      case "Assignment": {
        const symbol = use(node.name, node.nameSpan, scope, "write");
        const valueType = checkExpression(node.value, scope);
        if (symbol && valueType && symbol.type !== valueType) {
          report("TYPE_MISMATCH", `Cannot assign ${valueType} to '${node.name}' of type ${symbol.type}.`, node.value.span);
        }
        break;
      }
      case "Print": checkExpression(node.expression, scope); break;
      case "If":
        condition(node.condition, scope);
        checkBlock(node.thenBlock, scope, "if");
        if (node.elseBlock) checkBlock(node.elseBlock, scope, "else");
        break;
      case "While":
        condition(node.condition, scope);
        checkBlock(node.body, scope, "while");
        break;
      case "Block": checkBlock(node, scope, "block"); break;
    }
  }
  const global = newScope(null, "global", program.span);
  program.statements.forEach(stmt => checkStatement(stmt, global));
  return { valid: diagnostics.length === 0, diagnostics, symbols, scopes, references, expressionTypes };
}
