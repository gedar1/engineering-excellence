import type {
  Tool,
  ToolCall,
  ToolRegistry as ToolRegistryContract,
  ToolResult,
} from '../types/agent.js';

const READ_DOCUMENTS = 'read_documents';

/** Closed registry: the only accepted capability is the read-only document tool. */
export class ToolRegistry implements ToolRegistryContract {
  private readonly readDocuments?: Tool;

  constructor(tool?: Tool | readonly Tool[]) {
    const candidates = Array.isArray(tool) ? tool : tool ? [tool] : [];
    if (
      candidates.length > 1 ||
      candidates.some((candidate) => candidate.name !== READ_DOCUMENTS)
    ) {
      throw new Error('Only read_documents is supported');
    }
    this.readDocuments = candidates[0];
  }

  get(name: string): Tool | undefined {
    return name === READ_DOCUMENTS ? this.readDocuments : undefined;
  }

  has(name: string): boolean {
    return this.get(name) !== undefined;
  }

  execute(call: ToolCall): ToolResult | Promise<ToolResult> {
    const tool = this.get(call.name);
    if (!tool) return { success: false, error: 'tool not allowed' };
    return tool.execute(call);
  }
}
