export interface Span {
  start: number;
  end: number;
  line: number;
  column: number;
}
type Node<K extends string> = { kind: K; span: Span };
export type ValueType = "int" | "bool";

export type Expression =
  | (Node<"IntegerLiteral"> & { raw: string })
  | (Node<"BooleanLiteral"> & { value: boolean })
  | (Node<"Identifier"> & { name: string })
  | (Node<"UnaryExpression"> & { operator: string; operand: Expression })
  | (Node<"BinaryExpression"> & { operator: string; left: Expression; right: Expression });

export type Block = Node<"Block"> & { statements: Statement[] };
export type Statement =
  | (Node<"Declaration"> & { valueType: ValueType; name: string; nameSpan: Span; initializer: Expression })
  | (Node<"Assignment"> & { name: string; nameSpan: Span; value: Expression })
  | (Node<"Print"> & { expression: Expression })
  | (Node<"If"> & { condition: Expression; thenBlock: Block; elseBlock?: Block })
  | (Node<"While"> & { condition: Expression; body: Block })
  | Block;

export type Program = Node<"Program"> & { statements: Statement[] };
