"use client";

import { startTransition, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  Database,
  FileCode2,
  FileSearch,
  FolderPlus,
  FolderTree,
  GitPullRequest,
  Loader2,
  Network,
  Paperclip,
  Play,
  Route,
  Search,
  ShieldCheck,
  TerminalSquare,
  Wrench,
} from "lucide-react";

import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  Attachments,
} from "@/components/ai-elements/attachments";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputActionAddAttachments,
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuTrigger,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  bootstrap,
  createRepositoryResource,
  createThread,
  fetchApprovals,
  fetchGraph,
  fetchMemory,
  fetchResourceFileContent,
  fetchResourceFileTree,
  fetchResources,
  indexResource,
  runThread,
  type CreateRepositoryResourceInput,
  type Bootstrap,
} from "@/lib/api";
import type {
  AgentTodo,
  ApprovalRequest,
  ChatMessage,
  Finding,
  GraphEdge,
  GraphNode,
  ProjectAgentState,
  ProjectResource,
  ResourceFileEntry,
  RouteEvent,
  SubagentRun,
  ToolCallTrace,
  WorkspaceFile,
} from "@/lib/langgraph/types";

import { KnowledgeGraph } from "./knowledge-graph";

type FileContent = { path: string; size: number; content: string };
type FileTreeNode = ResourceFileEntry & { children: FileTreeNode[] };
type RepositoryDraft = {
  name: string;
  localPath: string;
  remoteUrl: string;
};
type StatusTone = "success" | "error";

const emptyRepositoryDraft: RepositoryDraft = {
  name: "",
  localPath: "",
  remoteUrl: "",
};

function inferRepositoryName(localPath: string): string {
  const parts = localPath.replaceAll("\\", "/").split("/").filter(Boolean);
  return parts.at(-1) ?? "Repository";
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function PromptComposer({
  busy,
  ready,
  onSend,
}: {
  busy: boolean;
  ready: boolean;
  onSend: (text: string, attachments: unknown[]) => void;
}) {
  const disabled = busy || !ready;
  return (
    <PromptInput
      className="rounded-[1.4rem] border-slate-200 bg-white/92 shadow-[0_16px_36px_rgba(148,163,184,0.18)] backdrop-blur"
      onSubmit={(message) => {
        if (disabled) return;
        const text = message.text.trim();
        if (!text) return;
        onSend(text, message.files);
      }}
    >
      <PromptInputBody>
        <PromptInputTextarea
          disabled={disabled}
          placeholder={
            ready
              ? "Ask the agent to debug, review, explain dependencies, or plan a patch..."
              : "Connecting to the backend and preparing the workspace..."
          }
        />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools>
          <PromptInputActionMenu>
            <PromptInputActionMenuTrigger asChild>
              <PromptInputButton disabled={disabled} tooltip="Attach files" type="button">
                <Paperclip className="size-4" />
              </PromptInputButton>
            </PromptInputActionMenuTrigger>
            <PromptInputActionMenuContent>
              <PromptInputActionAddAttachments />
            </PromptInputActionMenuContent>
          </PromptInputActionMenu>
        </PromptInputTools>
        <PromptInputSubmit disabled={disabled} status={busy ? "streaming" : "ready"} />
      </PromptInputFooter>
    </PromptInput>
  );
}

function renderContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((item) => renderContent(item)).join("\n");
  if (content && typeof content === "object") {
    const record = content as Record<string, unknown>;
    return renderContent(record.text ?? record.content ?? record.summary ?? JSON.stringify(record));
  }
  return String(content ?? "");
}

function StatusIcon({ status }: { status?: string }) {
  if (status === "completed") return <CheckCircle2 className="size-4 text-emerald-600" />;
  if (status === "in_progress") return <Clock3 className="size-4 text-cyan-700" />;
  if (status === "error") return <AlertCircle className="size-4 text-red-600" />;
  return <Circle className="size-4 text-zinc-400" />;
}

function StatusBadge({ status }: { status?: string }) {
  const label = status?.replace("_", " ") ?? "pending";
  return (
    <Badge className="h-6 shrink-0 capitalize" variant={status === "completed" ? "default" : "outline"}>
      {label}
    </Badge>
  );
}

function ChatPanel({
  messages,
  busy,
  ready,
  projectName,
  resourceName,
  bootError,
  onSend,
  onQuickPrompt,
}: {
  messages: ChatMessage[];
  busy: boolean;
  ready: boolean;
  projectName?: string;
  resourceName?: string;
  bootError?: string;
  onSend: (text: string, attachments: unknown[]) => void;
  onQuickPrompt: (text: string) => void;
}) {
  const suggestions = [
    "Review the repository architecture and call out the most important modules.",
    "Explain benchmark.py and show the dependency path around it.",
    "Find a likely improvement area and propose a safe, approval-gated plan.",
  ];
  return (
    <section className="gc-chat-panel flex min-h-[34rem] w-full shrink-0 flex-col lg:min-h-0 lg:w-[29rem]">
      <div className="flex h-14 items-center gap-2 border-b border-sky-100/80 bg-white/78 px-4 backdrop-blur">
        <Bot className="size-4 text-zinc-700" />
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-zinc-950">GraphCoder agent</h1>
          <p className="truncate text-xs text-zinc-500">
            {ready && projectName && resourceName
              ? `${projectName} · ${resourceName} ready for live agent work`
              : "Graph evidence, Deep Agents tools, approval-gated code work"}
          </p>
        </div>
        <Badge className="ml-auto h-6 shrink-0" variant={ready ? "default" : bootError ? "destructive" : "outline"}>
          {ready ? "Ready" : bootError ? "Offline" : "Loading"}
        </Badge>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-auto px-4 py-5">
        {!ready ? (
          <div
            className={[
              "rounded-xl border p-4 text-sm",
              bootError ? "border-red-200 bg-red-50 text-red-800" : "border-cyan-200 bg-cyan-50 text-cyan-900",
            ].join(" ")}
          >
            <div className="flex items-center gap-2 font-medium">
              {bootError ? <AlertCircle className="size-4" /> : <Loader2 className="size-4 animate-spin" />}
              {bootError ? "Backend connection failed" : "Preparing your workspace"}
            </div>
            <p className="mt-2 leading-6">
              {bootError
                ? bootError
                : "Creating a thread, loading graph context, and preparing repository evidence so the first task has the right grounding."}
            </p>
          </div>
        ) : null}
        {messages.map((message, index) => (
          <Message from={message.role} key={`${message.role}-${index}`}>
            <MessageContent
              className={
                message.role === "assistant"
                  ? "w-full rounded-[1.45rem] border border-sky-100 bg-white/90 px-5 py-4 text-slate-900 shadow-[0_18px_40px_rgba(148,163,184,0.14)] backdrop-blur"
                  : "text-slate-50"
              }
            >
              {message.role === "assistant" ? (
                <MessageResponse className="gc-markdown prose prose-zinc max-w-none text-sm text-slate-900">
                  {renderContent(message.content)}
                </MessageResponse>
              ) : (
                <p className="whitespace-pre-wrap leading-6 text-slate-50">{renderContent(message.content)}</p>
              )}
              {message.attachments?.length ? (
                <Attachments className="mt-2" variant="inline">
                  {message.attachments.map((attachment, attachmentIndex) => (
                    <Attachment data={attachment as never} key={attachmentIndex}>
                      <AttachmentPreview />
                      <AttachmentInfo />
                    </Attachment>
                  ))}
                </Attachments>
              ) : null}
            </MessageContent>
          </Message>
        ))}
        {ready && messages.length <= 1 ? (
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Quick starts</div>
            <div className="grid gap-2">
              {suggestions.map((suggestion) => (
                <button
                  className="rounded-2xl border border-sky-100 bg-white/82 px-3 py-3 text-left text-sm text-slate-700 shadow-[0_12px_28px_rgba(148,163,184,0.1)] transition-colors hover:border-teal-300 hover:bg-teal-50/80 hover:text-teal-950"
                  key={suggestion}
                  onClick={() => onQuickPrompt(suggestion)}
                  type="button"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {busy ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/92 p-3 text-sm text-amber-950 shadow-[0_12px_28px_rgba(251,191,36,0.12)]">
            <div className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" />
              Running the configured Deep Agent
            </div>
            <p className="mt-2 text-xs leading-5 text-amber-800/90">
              Local model runs usually take a few seconds. The workspace will refresh when the response is ready.
            </p>
          </div>
        ) : null}
      </div>
      <div className="border-t border-sky-100/80 bg-white/72 p-3 backdrop-blur">
        <PromptComposer busy={busy} onSend={onSend} ready={ready} />
      </div>
    </section>
  );
}

function TodoBoard({ todos, busy }: { todos: AgentTodo[]; busy: boolean }) {
  const completed = todos.filter((todo) => todo.status === "completed").length;
  const progress = todos.length ? Math.round((completed / todos.length) * 100) : 0;
  if (!todos.length && !busy) {
    return <p className="text-sm text-zinc-500">Run a task to see the agent plan and progress.</p>;
  }
  const visibleTodos = todos.length
    ? todos
    : [{ id: "starting", title: "Starting agent run", status: "in_progress", detail: "Waiting for model output." }];
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
          <span>Progress</span>
          <span>{progress}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-zinc-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="space-y-2">
        {visibleTodos.map((todo) => (
          <div className="rounded-md border border-zinc-200 bg-white p-3" key={todo.id}>
            <div className="flex items-start gap-2">
              <StatusIcon status={todo.status} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-zinc-950">{todo.title}</div>
                {todo.detail ? <p className="mt-1 text-xs leading-5 text-zinc-600">{todo.detail}</p> : null}
              </div>
              <StatusBadge status={todo.status} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SubagentPanel({ subagents }: { subagents: SubagentRun[] }) {
  if (!subagents.length) return <p className="text-sm text-zinc-500">Specialist activity appears after a run starts.</p>;
  return (
    <div className="space-y-2">
      {subagents.map((subagent) => (
        <div className="rounded-md border border-zinc-200 bg-white p-3" key={subagent.id}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <StatusIcon status={subagent.status} />
                <h3 className="truncate text-sm font-semibold text-zinc-950">{subagent.name}</h3>
              </div>
              <p className="mt-2 text-xs leading-5 text-zinc-600">{subagent.task}</p>
              {subagent.summary ? <p className="mt-1 text-xs leading-5 text-zinc-500">{subagent.summary}</p> : null}
            </div>
            <StatusBadge status={subagent.status} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ToolTracePanel({ tools }: { tools: ToolCallTrace[] }) {
  if (!tools.length) return <p className="text-sm text-zinc-500">Tool calls will show graph search, repo reads, and gated actions.</p>;
  return (
    <div className="space-y-2">
      {tools.map((tool) => (
        <div className="rounded-md border border-zinc-200 bg-white p-3" key={tool.id}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Wrench className="size-4 shrink-0 text-zinc-600" />
              <span className="truncate text-sm font-semibold text-zinc-950">{tool.name}</span>
            </div>
            <StatusBadge status={tool.status} />
          </div>
          <div className="mt-2 grid gap-2 text-xs text-zinc-600">
            {tool.input ? <div className="truncate">Input: {tool.input}</div> : null}
            {tool.output ? <div className="truncate">Output: {tool.output}</div> : null}
            {tool.risk ? <Badge variant="outline">{tool.risk}</Badge> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function buildTree(entries: ResourceFileEntry[]): FileTreeNode[] {
  const root = new Map<string, FileTreeNode>();
  const all = new Map<string, FileTreeNode>();
  for (const entry of entries) {
    all.set(entry.path, { ...entry, children: [] });
  }
  for (const node of all.values()) {
    const parentPath = node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/")) : "";
    const parent = parentPath ? all.get(parentPath) : undefined;
    if (parent) parent.children.push(node);
    else root.set(node.path, node);
  }
  const sortTree = (items: FileTreeNode[]) => {
    items.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "directory" ? -1 : 1));
    items.forEach((item) => sortTree(item.children));
  };
  const roots = [...root.values()];
  sortTree(roots);
  return roots;
}

function filterTree(nodes: FileTreeNode[], query: string): FileTreeNode[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return nodes;
  const visit = (items: FileTreeNode[]): FileTreeNode[] =>
    items
      .map((node) => {
        const children = visit(node.children);
        const matches = `${node.name} ${node.path}`.toLowerCase().includes(trimmed);
        if (!matches && !children.length) return null;
        return { ...node, children };
      })
      .filter((item): item is FileTreeNode => Boolean(item));
  return visit(nodes);
}

function FileTreeList({
  nodes,
  selectedPath,
  onSelect,
  expandedPaths,
  onToggleDirectory,
  forceExpanded,
}: {
  nodes: FileTreeNode[];
  selectedPath?: string;
  onSelect: (path: string) => void;
  expandedPaths: Set<string>;
  onToggleDirectory: (path: string) => void;
  forceExpanded?: boolean;
}) {
  return (
    <div className="space-y-1">
      {nodes.map((node) => (
        <div key={node.path}>
          <button
            className={[
              "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs text-zinc-700 transition-colors hover:bg-zinc-100",
              selectedPath === node.path ? "bg-cyan-50 text-cyan-900" : "",
            ].join(" ")}
            onClick={() => (node.type === "directory" ? onToggleDirectory(node.path) : onSelect(node.path))}
            type="button"
          >
            {node.type === "directory" ? (
              expandedPaths.has(node.path) ? (
                <ChevronDown className="size-3.5 shrink-0 text-zinc-500" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-zinc-500" />
              )
            ) : (
              <span className="size-3.5 shrink-0" />
            )}
            {node.type === "directory" ? (
              <FolderTree className="size-3.5 shrink-0 text-zinc-500" />
            ) : (
              <FileCode2 className="size-3.5 shrink-0 text-zinc-500" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
          {node.children.length && (forceExpanded || expandedPaths.has(node.path)) ? (
            <div className="ml-3 border-l border-zinc-200 pl-2">
              <FileTreeList
                expandedPaths={expandedPaths}
                forceExpanded={forceExpanded}
                nodes={node.children}
                onSelect={onSelect}
                onToggleDirectory={onToggleDirectory}
                selectedPath={selectedPath}
              />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function FileWorkspace({
  entries,
  selectedFile,
  loading,
  onSelectFile,
  workspaceFiles,
}: {
  entries: ResourceFileEntry[];
  selectedFile?: FileContent | null;
  loading: boolean;
  onSelectFile: (path: string) => void;
  workspaceFiles: WorkspaceFile[];
}) {
  const tree = useMemo(() => buildTree(entries), [entries]);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(new Set());
  const visibleTree = useMemo(() => filterTree(tree, deferredQuery), [deferredQuery, tree]);
  const expandedPaths = useMemo(() => {
    const next = new Set<string>(
      tree.filter((node) => node.type === "directory").map((node) => node.path)
    );
    if (selectedFile?.path) {
      const parts = selectedFile.path.split("/");
      let path = "";
      for (const part of parts.slice(0, -1)) {
        path = path ? `${path}/${part}` : part;
        next.add(path);
      }
    }
    for (const path of collapsedPaths) {
      next.delete(path);
    }
    return next;
  }, [collapsedPaths, selectedFile, tree]);

  function toggleDirectory(path: string) {
    setCollapsedPaths((current) => {
      const next = new Set(current);
      if (expandedPaths.has(path)) next.add(path);
      else next.delete(path);
      return next;
    });
  }

  return (
    <div className="grid min-h-[24rem] grid-cols-1 border-t border-zinc-200 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="min-h-0 border-b border-zinc-200 bg-white lg:border-r lg:border-b-0">
        <div className="border-b border-zinc-200 px-3 py-2">
          <div className="text-xs font-semibold text-zinc-950">Repository files</div>
          <div className="mt-2 flex items-center gap-2">
            <FileSearch className="size-3.5 text-zinc-500" />
            <Input
              className="h-8 text-xs"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter files and folders"
              value={query}
            />
          </div>
        </div>
        <div className="max-h-[20rem] overflow-auto p-2 lg:max-h-[36rem]">
          {visibleTree.length ? (
            <FileTreeList
              expandedPaths={expandedPaths}
              forceExpanded={Boolean(deferredQuery.trim())}
              nodes={visibleTree}
              onSelect={onSelectFile}
              onToggleDirectory={toggleDirectory}
              selectedPath={selectedFile?.path}
            />
          ) : (
            <p className="p-2 text-xs text-zinc-500">No matching files.</p>
          )}
        </div>
      </div>
      <div className="min-w-0 bg-zinc-50">
        <div className="flex h-10 items-center justify-between border-b border-zinc-200 bg-white px-3">
          <div className="min-w-0 truncate text-xs font-semibold text-zinc-950">{selectedFile?.path ?? "Select a file"}</div>
          {loading ? <Loader2 className="size-4 animate-spin text-zinc-500" /> : null}
        </div>
        {workspaceFiles.length ? (
          <div className="border-b border-zinc-200 bg-white px-3 py-2">
            <div className="mb-2 text-xs font-semibold text-zinc-950">Agent evidence files</div>
            <div className="flex flex-wrap gap-2">
              {workspaceFiles.slice(0, 8).map((file) => (
                <button
                  className="max-w-56 truncate rounded border border-cyan-200 bg-cyan-50 px-2 py-1 text-xs text-cyan-900"
                  key={file.path}
                  onClick={() => onSelectFile(file.path)}
                  type="button"
                >
                  {file.path}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <pre className="max-h-[34rem] overflow-auto p-4 font-mono text-xs leading-5 text-zinc-800">
          {selectedFile?.content ?? "File contents will appear here."}
        </pre>
      </div>
    </div>
  );
}

function Panel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-zinc-200 p-4">
      <div className="mb-3 flex items-center gap-2 text-zinc-700">
        {icon}
        <h2 className="text-sm font-semibold text-zinc-950">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function RightWorkspace({
  state,
  approvals,
  memoryCount,
  onIndex,
  indexing,
  indexStatus,
  statusTone,
  resources,
  selectedResourceId,
  onResourceChange,
  onCreateRepository,
  creatingRepository,
  selectedNode,
  connectedEdges,
  graphNodes,
  fileEntries,
  selectedFile,
  fileLoading,
  onSelectFile,
  busy,
}: {
  state?: ProjectAgentState;
  approvals: ApprovalRequest[];
  memoryCount: number;
  onIndex: () => void;
  indexing: boolean;
  indexStatus?: string;
  statusTone?: StatusTone;
  resources: ProjectResource[];
  selectedResourceId?: string;
  onResourceChange: (resourceId: string) => void;
  onCreateRepository: (draft: RepositoryDraft) => Promise<boolean>;
  creatingRepository: boolean;
  selectedNode?: GraphNode | null;
  connectedEdges: GraphEdge[];
  graphNodes: GraphNode[];
  fileEntries: ResourceFileEntry[];
  selectedFile?: FileContent | null;
  fileLoading: boolean;
  onSelectFile: (path: string) => void;
  busy: boolean;
}) {
  const route = state?.route_history ?? [];
  const findings = state?.findings ?? [];
  const selectedResource = resources.find((resource) => resource.id === selectedResourceId);
  const nodeById = new Map(graphNodes.map((node) => [node.id, node]));
  const [repoDialogOpen, setRepoDialogOpen] = useState(false);
  const [repositoryDraft, setRepositoryDraft] = useState<RepositoryDraft>(emptyRepositoryDraft);

  async function submitRepository() {
    const success = await onCreateRepository(repositoryDraft);
    if (!success) return;
    setRepoDialogOpen(false);
    setRepositoryDraft(emptyRepositoryDraft);
  }

  return (
    <aside className="flex min-h-[30rem] w-full shrink-0 flex-col bg-white lg:min-h-0 lg:w-[30rem]">
      <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4">
        <div className="flex items-center gap-2">
          <Network className="size-4 text-zinc-700" />
          <h2 className="text-sm font-semibold text-zinc-950">Agent workspace</h2>
        </div>
        <Button className="h-8 gap-2" disabled={indexing || !selectedResourceId} onClick={onIndex} size="sm">
          {indexing ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
          {selectedResource?.index_summary ? "Reindex" : "Index"}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <Panel icon={<Database className="size-4" />} title="Repository">
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <Select value={selectedResourceId} onValueChange={onResourceChange}>
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue placeholder="Select repository" />
                  </SelectTrigger>
                  <SelectContent>
                    {resources.filter((resource) => resource.resource_type === "repository").map((resource) => (
                      <SelectItem key={resource.id} value={resource.id}>
                        {resource.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                className="h-9 gap-2"
                disabled={creatingRepository}
                onClick={() => setRepoDialogOpen(true)}
                size="sm"
                type="button"
                variant="outline"
              >
                {creatingRepository ? <Loader2 className="size-3.5 animate-spin" /> : <FolderPlus className="size-3.5" />}
                Add
              </Button>
            </div>
            {selectedResource ? (
              <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">
                <div className="font-semibold text-zinc-950">{selectedResource.name}</div>
                <div className="mt-1 truncate">{selectedResource.config.local_path ?? selectedResource.config.remote_url}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge variant="outline">{selectedResource.resource_type}</Badge>
                  <Badge variant="outline">
                    {selectedResource.index_summary
                      ? `${selectedResource.index_summary.node_count} nodes`
                      : "not indexed"}
                  </Badge>
                  {approvals.length ? <Badge variant="outline">{approvals.length} pending approvals</Badge> : null}
                </div>
              </div>
            ) : null}
            {indexStatus ? (
              <div
                className={[
                  "rounded-md border p-2 text-xs",
                  statusTone === "error"
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800",
                ].join(" ")}
              >
                {indexStatus}
              </div>
            ) : null}
          </div>
        </Panel>
        <Panel icon={<Clock3 className="size-4" />} title="Plan">
          <TodoBoard busy={busy} todos={state?.todos ?? []} />
        </Panel>
        <Panel icon={<Bot className="size-4" />} title="Subagents">
          <SubagentPanel subagents={state?.subagents ?? []} />
        </Panel>
        <Panel icon={<TerminalSquare className="size-4" />} title="Tools">
          <ToolTracePanel tools={state?.tool_calls ?? []} />
        </Panel>
        <Panel icon={<Search className="size-4" />} title="Selected node">
          {selectedNode ? (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950">{selectedNode.name}</h3>
                <p className="mt-1 text-xs text-zinc-500">
                  {selectedNode.type} · degree {selectedNode.degree}
                </p>
              </div>
              {selectedNode.path ? (
                <button
                  className="w-full rounded-md border border-zinc-200 bg-zinc-50 p-2 text-left text-xs text-zinc-700"
                  onClick={() => onSelectFile(selectedNode.path ?? "")}
                  type="button"
                >
                  <div className="font-medium text-zinc-950">Path</div>
                  <div className="mt-1 break-all">{selectedNode.path}</div>
                  {selectedNode.sourceLocation ? <div className="mt-1">{selectedNode.sourceLocation}</div> : null}
                </button>
              ) : null}
              <div className="space-y-2">
                {connectedEdges.slice(0, 6).map((edge) => {
                  const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                  const otherNode = nodeById.get(otherId);
                  return (
                    <div className="rounded-md border border-zinc-200 p-2 text-xs" key={edge.id}>
                      <div className="font-medium text-zinc-900">{edge.type}</div>
                      <div className="mt-1 text-zinc-600">{otherNode?.name ?? otherId}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Click a graph node to inspect its relationships and open source files.</p>
          )}
        </Panel>
        <Panel icon={<Route className="size-4" />} title="Route">
          <div className="space-y-2">
            {route.length ? route.map((event: RouteEvent, index: number) => (
              <div className="border-l-2 border-zinc-200 pl-3" key={`${event.node}-${index}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-zinc-900">{event.node}</span>
                  <Badge variant="outline">{event.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-500">{event.detail}</p>
              </div>
            )) : <p className="text-sm text-zinc-500">No route yet.</p>}
          </div>
        </Panel>
        <Panel icon={<ShieldCheck className="size-4" />} title="Findings">
          <div className="space-y-3">
            {findings.length ? findings.map((finding: Finding, index: number) => (
              <div className="rounded-md border border-cyan-200 bg-cyan-50 p-3" key={index}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-950">{finding.title}</h3>
                  <span className="text-xs font-medium text-cyan-800">{Math.round(finding.confidence * 100)}%</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-zinc-600">{finding.summary}</p>
              </div>
            )) : <p className="text-sm text-zinc-500">No findings yet.</p>}
          </div>
        </Panel>
        <Panel icon={<GitPullRequest className="size-4" />} title="Approvals">
          <div className="space-y-2">
            {approvals.length ? approvals.map((approval) => (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3" key={approval.id}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-950">{approval.action_name}</span>
                  <Badge>{approval.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-600">Risk: {approval.risk}</p>
              </div>
            )) : <p className="text-sm text-zinc-500">No pending approvals for this thread.</p>}
          </div>
        </Panel>
        <Panel icon={<Database className="size-4" />} title="Memory">
          <p className="text-sm text-zinc-600">{memoryCount} governed memory candidates and records are available.</p>
        </Panel>
        <Panel icon={<Bot className="size-4" />} title="Reasoning">
          <Reasoning className="rounded-md border border-zinc-200">
            <ReasoningTrigger />
            <ReasoningContent>
              {(state?.reasoning ?? ["No run selected."]).map((item) => `- ${item}`).join("\n")}
            </ReasoningContent>
          </Reasoning>
        </Panel>
        <FileWorkspace
          entries={fileEntries}
          loading={fileLoading}
          onSelectFile={onSelectFile}
          selectedFile={selectedFile}
          workspaceFiles={state?.workspace_files ?? []}
        />
      </div>
      <Dialog
        open={repoDialogOpen}
        onOpenChange={(open) => {
          setRepoDialogOpen(open);
          if (!open && !creatingRepository) setRepositoryDraft(emptyRepositoryDraft);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add repository</DialogTitle>
            <DialogDescription>
              Point GraphCoder at another local codebase. It will be selected and indexed right away.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-800" htmlFor="repo-local-path">
                Local path
              </label>
              <Input
                id="repo-local-path"
                onChange={(event) =>
                  setRepositoryDraft((current) => ({ ...current, localPath: event.target.value }))
                }
                placeholder="D:\\Code\\SomeOtherRepo"
                value={repositoryDraft.localPath}
              />
              <p className="text-[11px] leading-5 text-zinc-500">
                The backend needs access to this folder on disk.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-800" htmlFor="repo-name">
                Display name
              </label>
              <Input
                id="repo-name"
                onChange={(event) => setRepositoryDraft((current) => ({ ...current, name: event.target.value }))}
                placeholder={`Use ${inferRepositoryName(repositoryDraft.localPath || "repository")} if left blank`}
                value={repositoryDraft.name}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-800" htmlFor="repo-remote-url">
                Remote URL
              </label>
              <Input
                id="repo-remote-url"
                onChange={(event) =>
                  setRepositoryDraft((current) => ({ ...current, remoteUrl: event.target.value }))
                }
                placeholder="https://github.com/org/repo"
                value={repositoryDraft.remoteUrl}
              />
            </div>
          </div>
          <DialogFooter>
            <Button disabled={creatingRepository} onClick={() => setRepoDialogOpen(false)} type="button" variant="outline">
              Cancel
            </Button>
            <Button
              className="gap-2"
              disabled={creatingRepository || !repositoryDraft.localPath.trim()}
              onClick={() => void submitRepository()}
              type="button"
            >
              {creatingRepository ? <Loader2 className="size-4 animate-spin" /> : <FolderPlus className="size-4" />}
              Add and index
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

export function AgentCockpit() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [bootStatus, setBootStatus] = useState<"loading" | "ready" | "error">("loading");
  const [bootError, setBootError] = useState<string>();
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Connecting to the backend and loading the repository workspace...",
    },
  ]);
  const [state, setState] = useState<ProjectAgentState | undefined>();
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [resources, setResources] = useState<ProjectResource[]>([]);
  const [selectedResourceId, setSelectedResourceId] = useState("");
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [memoryCount, setMemoryCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [indexStatus, setIndexStatus] = useState<string>();
  const [statusTone, setStatusTone] = useState<StatusTone>("success");
  const [creatingRepository, setCreatingRepository] = useState(false);
  const [fileEntries, setFileEntries] = useState<ResourceFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const focus = useMemo(() => state?.user_goal?.split(/\s+/).find((term) => term.length > 5) ?? "", [state]);
  const graphSpotlightPaths = useMemo(
    () => (state?.workspace_files ?? []).map((file) => file.path).filter((path): path is string => Boolean(path)),
    [state?.workspace_files]
  );
  const selectedResource = useMemo(
    () => resources.find((resource) => resource.id === selectedResourceId),
    [resources, selectedResourceId]
  );
  const ready = bootStatus === "ready" && Boolean(boot) && Boolean(threadId);

  useEffect(() => {
    let cancelled = false;

    async function loadWorkspace() {
      setBootStatus("loading");
      setBootError(undefined);
      try {
        const payload = await bootstrap();
        if (cancelled) return;
        setBoot(payload);
        setSelectedResourceId(payload.ids.resource_id);

        const threadPromise = createThread(payload.ids);
        const resourcesPromise = fetchResources(payload.ids.project_id);
        const graphPromise = fetchGraph(payload.ids.project_id, undefined, payload.ids.resource_id);
        const memoryPromise = fetchMemory(payload.ids.project_id);
        const treePromise = fetchResourceFileTree(payload.ids.project_id, payload.ids.resource_id);

        const thread = await threadPromise;
        if (cancelled) return;
        setThreadId(thread.id);

        const [resourcesPayload, graph, memory, tree, approvalPayload] = await Promise.all([
          resourcesPromise,
          graphPromise,
          memoryPromise,
          treePromise,
          fetchApprovals(payload.ids.project_id, { limit: 6, status: "pending", threadId: thread.id }),
        ]);
        if (cancelled) return;

        setResources(resourcesPayload);
        startTransition(() => {
          setNodes(graph.nodes);
          setEdges(graph.edges);
        });
        setMemoryCount(memory.records.length + memory.candidates.length);
        setApprovals(approvalPayload);
        setFileEntries(tree.entries);
        setMessages([
          {
            role: "assistant",
            content:
              "Workspace ready. The repository graph and evidence panels are loaded, so you can ask for debugging, reviews, dependency explanations, or approval-gated implementation plans.",
          },
        ]);
        setBootStatus("ready");
      } catch (error) {
        if (cancelled) return;
        const message = (error as Error).message;
        setBootStatus("error");
        setBootError(message);
        setMessages([{ role: "assistant", content: `Backend unavailable: ${message}` }]);
      }
    }

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, []);

  async function loadResourceWorkspace(resourceId: string, nextFocus?: string) {
    if (!boot) return;
    const [graph, tree] = await Promise.all([
      fetchGraph(boot.ids.project_id, nextFocus, resourceId),
      fetchResourceFileTree(boot.ids.project_id, resourceId),
    ]);
    startTransition(() => {
      setNodes(graph.nodes);
      setEdges(graph.edges);
      setSelectedNode((current) => (current ? graph.nodes.find((node) => node.id === current.id) ?? null : current));
    });
    setFileEntries(tree.entries);
  }

  async function handleSelectFile(path: string) {
    if (!boot || !selectedResourceId || !path) return;
    setFileLoading(true);
    try {
      setSelectedFile(await fetchResourceFileContent(boot.ids.project_id, selectedResourceId, path));
    } catch (error) {
      setSelectedFile({ path, size: 0, content: `Unable to load file: ${(error as Error).message}` });
    } finally {
      setFileLoading(false);
    }
  }

  async function handleIndex() {
    if (!boot || !selectedResourceId) return;
    setIndexing(true);
    setIndexStatus(undefined);
    setStatusTone("success");
    try {
      const result = await indexResource(boot.ids.project_id, selectedResourceId);
      const [resourcesPayload, memory] = await Promise.all([
        fetchResources(boot.ids.project_id),
        fetchMemory(boot.ids.project_id),
      ]);
      setResources(resourcesPayload);
      await loadResourceWorkspace(selectedResourceId);
      setIndexStatus(
        `Index ${result.status}: ${String(result.summary.node_count ?? "?")} nodes, ${String(result.summary.edge_count ?? "?")} edges`
      );
      setMemoryCount(memory.records.length + memory.candidates.length);
    } catch (error) {
      setStatusTone("error");
      setIndexStatus(`Index failed: ${(error as Error).message}`);
    } finally {
      setIndexing(false);
    }
  }

  async function handleCreateRepository(draft: RepositoryDraft) {
    if (!boot) return false;
    const localPath = draft.localPath.trim();
    if (!localPath) {
      setStatusTone("error");
      setIndexStatus("Enter a local repository path to add a new codebase.");
      return false;
    }
    const name = draft.name.trim() || inferRepositoryName(localPath);
    const remoteUrl = draft.remoteUrl.trim();
    const baseSlug = slugify(name) || slugify(localPath) || "repository";
    const usedSlugs = new Set(resources.map((resource) => resource.slug));
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    const payload: CreateRepositoryResourceInput = {
      orgId: boot.ids.org_id,
      name,
      slug,
      localPath,
      remoteUrl: remoteUrl || undefined,
    };
    setCreatingRepository(true);
    setIndexing(true);
    setIndexStatus(undefined);
    setStatusTone("success");
    try {
      const created = await createRepositoryResource(boot.ids.project_id, payload);
      const result = await indexResource(boot.ids.project_id, created.id);
      const [resourcesPayload, memory] = await Promise.all([
        fetchResources(boot.ids.project_id),
        fetchMemory(boot.ids.project_id),
      ]);
      setSelectedResourceId(created.id);
      setSelectedNode(null);
      setSelectedFile(null);
      setState(undefined);
      setResources(resourcesPayload);
      await loadResourceWorkspace(created.id);
      setMemoryCount(memory.records.length + memory.candidates.length);
      setIndexStatus(
        `Added and indexed ${name}: ${String(result.summary.node_count ?? "?")} nodes, ${String(result.summary.edge_count ?? "?")} edges`
      );
      return true;
    } catch (error) {
      setStatusTone("error");
      setIndexStatus(`Repository setup failed: ${(error as Error).message}`);
      return false;
    } finally {
      setCreatingRepository(false);
      setIndexing(false);
    }
  }

  async function handleSend(text: string, attachments: unknown[]) {
    if (!boot || !threadId || !ready) return;
    setBusy(true);
    setMessages((current) => [...current, { role: "user", content: text, attachments }]);
    try {
      const run = await runThread(threadId, boot.ids, text, attachments, { resourceId: selectedResourceId });
      setState(run.state);
      setMessages((current) => [...current, { role: "assistant", content: run.state.final_response ?? "Run completed." }]);
      const [graph, approvalPayload, memory] = await Promise.all([
        fetchGraph(boot.ids.project_id, text, selectedResourceId, {
          includePaths: run.state.workspace_files?.map((file) => file.path).filter(Boolean),
        }),
        fetchApprovals(boot.ids.project_id, { limit: 6, status: "pending", threadId }),
        fetchMemory(boot.ids.project_id),
      ]);
      startTransition(() => {
        setNodes(graph.nodes);
        setEdges(graph.edges);
        setSelectedNode((current) => (current ? graph.nodes.find((node) => node.id === current.id) ?? null : current));
      });
      setApprovals(approvalPayload);
      setMemoryCount(memory.records.length + memory.candidates.length);
      const firstWorkspaceFile = run.state.workspace_files?.[0]?.path;
      if (firstWorkspaceFile) await handleSelectFile(firstWorkspaceFile);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: `The live Deep Agent run failed: ${(error as Error).message}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleResourceChange(resourceId: string) {
    setSelectedResourceId(resourceId);
    setSelectedNode(null);
    setSelectedFile(null);
    setState(undefined);
    setIndexStatus(undefined);
    setStatusTone("success");
    if (boot) {
      try {
        await loadResourceWorkspace(resourceId, focus);
      } catch (error) {
        startTransition(() => {
          setNodes([]);
          setEdges([]);
        });
        setFileEntries([]);
        setStatusTone("error");
        setIndexStatus(`Unable to load repository: ${(error as Error).message}`);
      }
    }
  }

  const connectedEdges = useMemo(
    () => (selectedNode ? edges.filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id) : []),
    [edges, selectedNode]
  );

  return (
    <main className="grid min-h-dvh grid-cols-1 bg-[radial-gradient(circle_at_top,_#f5fbff,_#f8fafc_35%,_#ffffff_100%)] text-zinc-950 lg:h-dvh lg:grid-cols-[minmax(20rem,29rem)_minmax(0,1fr)_minmax(22rem,30rem)]">
      <ChatPanel
        bootError={bootError}
        busy={busy}
        messages={messages}
        onQuickPrompt={(text) => void handleSend(text, [])}
        onSend={handleSend}
        projectName={boot?.project.name}
        ready={ready}
        resourceName={selectedResource?.name ?? boot?.resource.name}
      />
      <KnowledgeGraph
        edges={edges}
        focus={focus}
        nodes={nodes}
        onNodeSelect={setSelectedNode}
        selectedNodeId={selectedNode?.id}
        tracePaths={graphSpotlightPaths}
      />
      <RightWorkspace
        approvals={approvals}
        busy={busy}
        connectedEdges={connectedEdges}
        fileEntries={fileEntries}
        fileLoading={fileLoading}
        graphNodes={nodes}
        creatingRepository={creatingRepository}
        indexing={indexing}
        indexStatus={indexStatus}
        memoryCount={memoryCount}
        onCreateRepository={handleCreateRepository}
        onIndex={handleIndex}
        onResourceChange={handleResourceChange}
        onSelectFile={handleSelectFile}
        resources={resources}
        selectedFile={selectedFile}
        selectedNode={selectedNode}
        selectedResourceId={selectedResourceId}
        statusTone={statusTone}
        state={state}
      />
    </main>
  );
}
