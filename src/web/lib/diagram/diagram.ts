import type {
  FunctionDescription,
  ListNode,
  Parameter,
  ParameterKind,
  Span,
  SyntaxNode,
} from "../lisp";

export interface Diagram {
  items: DiagramItem[];
  definitions: Definition[];
}

export type DiagramItem =
  { type: "definition"; definition: Definition } | { type: "step"; step: Step };

export type DefinitionHead = "defcommand" | "defun" | "defmacro";

export interface Definition extends Span {
  head: DefinitionHead;
  node: ListNode;
  name: TextField;
  parameterList: SyntaxNode;
  parameters: DefinitionParameter[];
  doc: TextField | undefined;
  label: OptionField | undefined;
  category: OptionField | undefined;
  body: Body;
}

export interface TextField extends Span {
  text: string;
}

export interface OptionField extends TextField {
  keyword: Span;
}

export interface DefinitionParameter extends Span {
  name: string;
  kind?: ParameterKind;
  prompt?: string;
  optional?: boolean;
  rest?: boolean;
}

export interface Place {
  elements: readonly SyntaxNode[];
  index: number;
  first: number;
  end: number;
}

export interface Body {
  container: ListNode | undefined;
  elements: readonly SyntaxNode[];
  first: number;
  end: number;
  steps: Step[];
  limit?: number;
}

export type StepType = "call" | "block" | "branch" | "loop" | "set" | "text";

export interface Step extends Span {
  type: StepType;
  head: string;
  title: string;
  text: string;
  node: SyntaxNode;
  description?: FunctionDescription;
  slots: Slot[];
  sections: Section[];
  place: Place;
}

export interface Section {
  label: string;
  slots: Slot[];
  body: Body;
}

export type SlotType = "string" | "number" | "symbol" | "quoted" | "call" | "other";

export interface Slot extends Span {
  text: string;
  type: SlotType;
  label: string;
  parameter?: Parameter;
  node: SyntaxNode;
  call?: Step;
  place: Place;
}

export function spanKey(span: Span): string {
  return `${span.start}-${span.end}`;
}
