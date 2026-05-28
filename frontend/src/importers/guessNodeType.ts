import type { GraphNodeType } from "../utils/graphFilter";

export function guessNodeType(label: string): GraphNodeType {
  const l = label.toLowerCase();
  if (
    /alert|incident|error|fail|outage|event|alarm|trigger|action|resolved|warning/.test(
      l,
    )
  ) {
    return "event";
  }
  if (
    /db|database|storage|repo|bucket|vault|provider|gateway|team|user|org|person|company|external/.test(
      l,
    )
  ) {
    return "entity";
  }
  return "component";
}
