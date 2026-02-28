import type { AgentDefinition } from '@/lib/catalogTypes';
import { generatedAgentCatalog } from '@/lib/agentCatalog.generated';

const agentOverrides: Partial<Record<string, Partial<AgentDefinition>>> = {};

export const agentCatalog: AgentDefinition[] = generatedAgentCatalog.map((agent) => {
  const override = agentOverrides[agent.key];
  return {
    ...agent,
    ...override,
    dependsOnDomains: override?.dependsOnDomains ?? agent.dependsOnDomains,
    dependsOnFields: override?.dependsOnFields ?? agent.dependsOnFields,
  };
});

export type { AgentDefinition } from '@/lib/catalogTypes';
