import { useState } from "react";
import { useTasks, useCreateTask, useUpdateTask, useDeleteTask, useTaskComments, useCreateComment } from "@/hooks/use-tasks";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useProjects } from "@/hooks/use-projects";
import { useUsers } from "@/hooks/use-users";
import { useBanks } from "@/hooks/use-banks";
import { usePermissions } from "@/hooks/use-permissions";
import { LayoutShell } from "@/components/layout-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Plus, Pencil, Trash2, Loader2, Rocket, MessageSquare, Download, Eye, EyeOff } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type Task } from "@shared/schema";
import { format } from "date-fns";

// Schema for tasks
const taskSchema = z.object({
  projectId: z.coerce.number().min(1, "Project is required"),
  taskDescription: z.string().min(1, "Description is required"),
  assignedTo: z.string().optional(),
  priority: z.enum(["Low", "Medium", "High", "Critical"]),
  taskStatus: z.enum(["Open", "In Progress", "On Hold", "Completed", "Review"]),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  releaseDate: z.string().optional(),
  appReceivedDate: z.string().optional(),
});

interface TaskFilters {
  priority?: string[];
  status?: string[];
  projectId?: string[];
  bankId?: string[];
  assignedTo?: string[];
  releaseStartDate?: string;
  releaseEndDate?: string;
  startDateFrom?: string;
  startDateTo?: string;
}

export default function TasksPage() {
  const [filters, setFilters] = useState<TaskFilters>(() => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("projectId");
    const bankId = params.get("bankId");
    return {
      projectId: projectId ? projectId.split(",") : undefined,
      bankId: bankId ? bankId.split(",") : undefined
    };
  });
  const { data, isLoading } = useTasks(filters);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [commentingTaskId, setCommentingTaskId] = useState<number | null>(null);
  const { data: projects } = useProjects();
  const { data: users } = useUsers();
  const { data: banksData } = useBanks();
  const permissions = usePermissions();

  // Create a map for email -> fullName lookup, using lowercase email to deduplicate
  const userNameMap = new Map<string, string>();
  const uniqueUsersMap = new Map<string, typeof users extends Array<infer U> ? U : any>();
  
  users?.forEach(user => {
    const lowerEmail = user.email.toLowerCase();
    userNameMap.set(lowerEmail, user.fullName);
    if (!uniqueUsersMap.has(lowerEmail)) {
      uniqueUsersMap.set(lowerEmail, user);
    }
  });
  const uniqueUsers = Array.from(uniqueUsersMap.values());

  const handleFilterChange = (key: keyof TaskFilters, value: any) => {
    setFilters(prev => ({ ...prev, [key]: Array.isArray(value) && value.length === 0 ? undefined : value === "" ? undefined : value }));
  };

  const getPriorityColor = (p: string) => {
    switch(p) {
      case 'Critical': return 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800';
      case 'High': return 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-400 dark:border-orange-800';
      case 'Medium': return 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800';
      default: return 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800';
    }
  };

  const getStatusColor = (s: string) => {
    switch(s) {
      case 'Completed': return 'bg-green-500/10 text-green-600 dark:text-green-400';
      case 'In Progress': return 'bg-blue-500/10 text-blue-600 dark:text-blue-400';
      case 'Review': return 'bg-purple-500/10 text-purple-600 dark:text-purple-400';
      case 'On Hold': return 'bg-gray-500/10 text-gray-600 dark:text-gray-400';
      default: return 'bg-slate-500/10 text-slate-600 dark:text-slate-400';
    }
  };

  return (
    <LayoutShell>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold" data-testid="text-page-title">Tasks</h1>
          <p className="text-muted-foreground mt-1">Manage deliverables and timelines.</p>
        </div>
        <Button onClick={() => { setEditingTask(null); setIsDialogOpen(true); }} className="btn-gradient" data-testid="button-new-task" disabled={!permissions.isAdmin}>
          <Plus className="w-4 h-4 mr-2" />
          New Task
        </Button>
      </div>

      <div className="glass-card rounded-xl p-6 border border-border/50 shadow-sm space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="space-y-2">
            <Label className="text-xs">Priority</Label>
            <MultiSelect
              options={[
                { label: "Low", value: "Low" },
                { label: "Medium", value: "Medium" },
                { label: "High", value: "High" },
                { label: "Critical", value: "Critical" },
              ]}
              selected={filters.priority || []}
              onChange={(v) => handleFilterChange("priority", v)}
              placeholder="All Priorities"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Status</Label>
            <MultiSelect
              options={[
                { label: "Open", value: "Open" },
                { label: "In Progress", value: "In Progress" },
                { label: "Review", value: "Review" },
                { label: "On Hold", value: "On Hold" },
                { label: "Completed", value: "Completed" },
              ]}
              selected={filters.status || []}
              onChange={(v) => handleFilterChange("status", v)}
              placeholder="All Statuses"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Project</Label>
            <MultiSelect
              options={projects?.data.map(p => ({ label: p.projectName, value: p.projId.toString() })) || []}
              selected={filters.projectId || []}
              onChange={(v) => handleFilterChange("projectId", v)}
              placeholder="All Projects"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Institute</Label>
            <MultiSelect
              options={banksData?.data.map(b => ({ label: b.bankName, value: b.bankId.toString() })) || []}
              selected={filters.bankId || []}
              onChange={(v) => handleFilterChange("bankId", v)}
              placeholder="All Institutes"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Assigned To</Label>
            <MultiSelect
              options={[
                { label: "Unassigned", value: "unassigned" },
                ...(uniqueUsers.map(user => ({ label: user.fullName, value: user.email.toLowerCase() })))
              ]}
              selected={filters.assignedTo || []}
              onChange={(v) => handleFilterChange("assignedTo", v)}
              placeholder="All Users"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Button 
              variant="outline" 
              className="w-full h-9" 
              onClick={() => setFilters({})}
              data-testid="button-clear-filters"
            >
              Clear Filters
            </Button>
            <Button 
              variant="outline" 
              className="w-full h-9" 
              onClick={async () => {
                try {
                  const params = new URLSearchParams();
                  Object.entries(filters).forEach(([key, value]) => {
                    if (value !== undefined && value !== null && value !== '') {
                      if (Array.isArray(value)) {
                        if (value.length > 0) {
                          params.append(key, value.join(','));
                        }
                      } else {
                        params.append(key, String(value));
                      }
                    }
                  });
                  const token = localStorage.getItem("token");
                  const headers: Record<string, string> = {};
                  if (token) {
                    headers["Authorization"] = `Bearer ${token}`;
                  }
                  const res = await fetch(`/api/tasks/export?${params.toString()}`, {
                    headers,
                    credentials: "include"
                  });
                  if (!res.ok) {
                    throw new Error("Failed to export tasks");
                  }
                  const blob = await res.blob();
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  const contentDisposition = res.headers.get('Content-Disposition');
                  const filename = contentDisposition 
                    ? contentDisposition.split('filename=')[1]?.replace(/"/g, '') || 'tasks_export.xlsx'
                    : 'tasks_export.xlsx';
                  a.download = filename;
                  document.body.appendChild(a);
                  a.click();
                  window.URL.revokeObjectURL(url);
                  document.body.removeChild(a);
                } catch (error) {
                  console.error('Export failed:', error);
                  alert('Failed to export tasks. Please try again.');
                }
              }}
              data-testid="button-export-excel"
            >
              <Download className="w-4 h-4 mr-2" />
              Export Excel
            </Button>
          </div>
        </div>

        <div className="pt-4 border-t border-border/50">
          <div className="flex flex-col sm:flex-row gap-6">
            <div className="space-y-2">
              <Label className="text-xs">Release Date</Label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground min-w-[30px]">From</span>
                  <Input 
                    type="date" 
                    className="h-9 w-[150px]" 
                    value={filters.releaseStartDate || ""} 
                    onChange={(e) => handleFilterChange("releaseStartDate", e.target.value)}
                    data-testid="input-filter-release-start"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground min-w-[20px]">To</span>
                  <Input 
                    type="date" 
                    className="h-9 w-[150px]" 
                    value={filters.releaseEndDate || ""} 
                    onChange={(e) => handleFilterChange("releaseEndDate", e.target.value)}
                    data-testid="input-filter-release-end"
                  />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Start Date</Label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground min-w-[30px]">From</span>
                  <Input 
                    type="date" 
                    className="h-9 w-[150px]" 
                    value={filters.startDateFrom || ""} 
                    onChange={(e) => handleFilterChange("startDateFrom", e.target.value)}
                    data-testid="input-filter-start-date-from"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground min-w-[20px]">To</span>
                  <Input 
                    type="date" 
                    className="h-9 w-[150px]" 
                    value={filters.startDateTo || ""} 
                    onChange={(e) => handleFilterChange("startDateTo", e.target.value)}
                    data-testid="input-filter-start-date-to"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card rounded-xl overflow-hidden border border-border/50 shadow-sm">
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead>Institute</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Assigned To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>App Received</TableHead>
                <TableHead>Start Date</TableHead>
                <TableHead>Release Date</TableHead>
                <TableHead>Comments</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.map((task) => (
                <TableRow key={task.taskId} className="hover:bg-muted/30 transition-colors" data-testid={`row-task-${task.taskId}`}>
                  <TableCell className="font-medium max-w-[240px] truncate" title={task.taskDescription}>
                    {task.taskDescription}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground min-w-[120px]">{task.bankName || "-"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground min-w-[120px]">{task.projectName}</TableCell>
                  <TableCell>
                    {task.assignedTo ? (
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                          {(userNameMap.get(task.assignedTo.toLowerCase()) || task.assignedTo).substring(0, 2).toUpperCase()}
                        </div>
                        <span className="text-sm" data-testid={`text-assigned-${task.taskId}`}>
                          {userNameMap.get(task.assignedTo.toLowerCase()) || task.assignedTo}
                        </span>
                      </div>
                    ) : <span className="text-muted-foreground text-xs italic">Unassigned</span>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className={getStatusColor(task.taskStatus as string)}>
                      {task.taskStatus}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={getPriorityColor(task.priority as string)}>
                      {task.priority}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    {task.appReceivedDate ? format(new Date(task.appReceivedDate), 'MMM d, yyyy') : "-"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {task.startDate ? format(new Date(task.startDate), 'MMM d, yyyy') : "-"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {task.releaseDate ? format(new Date(task.releaseDate), 'MMM d, yyyy') : "-"}
                  </TableCell>
                  <TableCell>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="px-2 py-0 h-7 gap-1.5 hover:bg-primary/5 text-primary"
                      onClick={() => setCommentingTaskId(task.taskId)}
                      disabled={!permissions.canEditTask(task.taskId)}
                      data-testid={`button-comments-${task.taskId}`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {task.commentCount > 0 ? task.commentCount : "Add"}
                    </Button>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <WatchButton taskId={task.taskId} />
                      <Button variant="ghost" size="icon" onClick={() => { setEditingTask(task); setIsDialogOpen(true); }} disabled={!permissions.isAdmin} data-testid={`button-edit-${task.taskId}`}>
                        <Pencil className="w-4 h-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <DeleteTaskButton id={task.taskId} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="h-32 text-center text-muted-foreground">
                    No tasks found. Time to get to work!
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <TaskDialog 
        open={isDialogOpen} 
        onOpenChange={setIsDialogOpen} 
        initialData={editingTask} 
      />

      <Dialog open={!!commentingTaskId} onOpenChange={(open) => !open && setCommentingTaskId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Task Comments</DialogTitle>
            <DialogDescription>
              View and add comments for this task.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            {commentingTaskId && <CommentsList taskId={commentingTaskId} />}
          </div>
        </DialogContent>
      </Dialog>
    </LayoutShell>
  );
}

function TaskDialog({ open, onOpenChange, initialData }: { open: boolean, onOpenChange: (open: boolean) => void, initialData: Task | null }) {
  const { toast } = useToast();
  const createMutation = useCreateTask();
  const updateMutation = useUpdateTask();
  const { data: projects } = useProjects();
  const { data: users } = useUsers();
  const uniqueUsersMap = new Map<string, typeof users extends Array<infer U> ? U : any>();
  users?.forEach(user => {
    uniqueUsersMap.set(user.email.toLowerCase(), user);
  });
  const uniqueUsers = Array.from(uniqueUsersMap.values());
  const permissions = usePermissions();
  
  const form = useForm<z.infer<typeof taskSchema>>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      taskDescription: "",
      priority: "Medium",
      taskStatus: "Open",
      assignedTo: "",
    },
    values: initialData ? {
      projectId: initialData.projectId,
      taskDescription: initialData.taskDescription,
      assignedTo: initialData.assignedTo || "",
      priority: initialData.priority as any,
      taskStatus: initialData.taskStatus as any,
      startDate: initialData.startDate ? new Date(initialData.startDate).toISOString().split('T')[0] : undefined,
      dueDate: initialData.dueDate ? new Date(initialData.dueDate).toISOString().split('T')[0] : undefined,
      releaseDate: initialData.releaseDate ? new Date(initialData.releaseDate).toISOString().split('T')[0] : undefined,
      appReceivedDate: initialData.appReceivedDate ? new Date(initialData.appReceivedDate).toISOString().split('T')[0] : undefined,
    } : undefined
  });

  const onSubmit = (data: z.infer<typeof taskSchema>) => {
    const submissionData = {
      ...data,
      assignedTo: data.assignedTo === "unassigned" || data.assignedTo === "" ? null : data.assignedTo,
      startDate: data.startDate === "" ? null : data.startDate,
      dueDate: data.dueDate === "" ? null : data.dueDate,
      releaseDate: data.releaseDate === "" ? null : data.releaseDate,
      appReceivedDate: data.appReceivedDate === "" ? null : data.appReceivedDate,
    };
    if (initialData) {
      updateMutation.mutate({ id: initialData.taskId, ...submissionData }, {
        onSuccess: () => {
          toast({ title: "Task updated" });
          onOpenChange(false);
          form.reset();
        },
        onError: (err) => {
          toast({ title: "Error", description: err.message, variant: "destructive" });
        }
      });
    } else {
      createMutation.mutate(submissionData as any, {
        onSuccess: () => {
          toast({ title: "Task created" });
          onOpenChange(false);
          form.reset();
        },
        onError: (err) => {
          toast({ title: "Error", description: err.message, variant: "destructive" });
        }
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initialData ? "Edit Task" : "New Task"}</DialogTitle>
          <DialogDescription>
            {initialData ? `Task ID: #${initialData.taskId}` : "Create a new task for your team."}
          </DialogDescription>
        </DialogHeader>

        <div className={`grid ${initialData ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} gap-8 pt-4`}>
          <form id="task-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea {...form.register("taskDescription")} placeholder="What needs to be done?" className="h-24" data-testid="input-task-description" />
              {form.formState.errors.taskDescription && <p className="text-xs text-destructive">{form.formState.errors.taskDescription.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>Project</Label>
              <Controller
                control={form.control}
                name="projectId"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value?.toString()}>
                    <SelectTrigger data-testid="select-project"><SelectValue placeholder="Select Project" /></SelectTrigger>
                    <SelectContent>
                      {projects?.data.map(proj => (
                        <SelectItem key={proj.projId} value={proj.projId.toString()}>{proj.projectName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.projectId && <p className="text-xs text-destructive">{form.formState.errors.projectId.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Assigned To</Label>
                <Controller
                  control={form.control}
                  name="assignedTo"
                  render={({ field }) => (
                    <Select onValueChange={field.onChange} value={field.value || "unassigned"}>
                      <SelectTrigger data-testid="select-assigned-to"><SelectValue placeholder="Select User" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {uniqueUsers.map(user => (
                          <SelectItem key={user.userId} value={user.email}>{user.fullName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <Controller
                  control={form.control}
                  name="priority"
                  render={({ field }) => (
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger data-testid="select-priority"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Low">Low</SelectItem>
                        <SelectItem value="Medium">Medium</SelectItem>
                        <SelectItem value="High">High</SelectItem>
                        <SelectItem value="Critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
               <div className="space-y-2">
                <Label>Status</Label>
                <Controller
                  control={form.control}
                  name="taskStatus"
                  render={({ field }) => (
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger data-testid="select-status"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Open">Open</SelectItem>
                        <SelectItem value="In Progress">In Progress</SelectItem>
                        <SelectItem value="Review">Review</SelectItem>
                        <SelectItem value="On Hold">On Hold</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
               <div className="space-y-2">
                <Label>Due Date</Label>
                <Input type="date" {...form.register("dueDate")} data-testid="input-due-date" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input type="date" {...form.register("startDate")} data-testid="input-start-date" />
              </div>
              <div className="space-y-2">
                <Label>App Received Date</Label>
                <Input type="date" {...form.register("appReceivedDate")} data-testid="input-app-received-date" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Release Date</Label>
                <Input type="date" {...form.register("releaseDate")} data-testid="input-client-release-date" />
              </div>
            </div>

            <div className="flex justify-start pt-4">
              <Button type="submit" className="w-full" disabled={createMutation.isPending || updateMutation.isPending || !permissions.isAdmin} data-testid="button-save-task">
                {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Task Details
              </Button>
            </div>
          </form>

          {/* Comments Section - Only visible when editing */}
          {initialData && (
            <div className="border-l pl-8 space-y-4">
              <h3 className="font-semibold flex items-center gap-2">
                <MessageSquare className="w-4 h-4" /> Comments
              </h3>
              <CommentsList taskId={initialData.taskId} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CommentsList({ taskId }: { taskId: number }) {
  const { data: comments, isLoading } = useTaskComments(taskId);
  const createComment = useCreateComment();
  const permissions = usePermissions();
  const [newComment, setNewComment] = useState("");

  const handlePostComment = () => {
    if (!newComment.trim()) return;
    createComment.mutate({ taskId, data: { commentText: newComment } }, {
      onSuccess: () => setNewComment("")
    });
  };

  return (
    <div className="flex flex-col h-full max-h-[500px]">
      <ScrollArea className="flex-1 pr-4 -mr-4 mb-4">
        <div className="space-y-4">
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : comments?.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No comments yet.</p>
          ) : (
            comments?.map((comment) => (
              <div key={comment.commentId} className="bg-muted/50 p-3 rounded-lg text-sm">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold text-primary">{comment.commentedBy}</span>
                  <span className="text-xs text-muted-foreground">
                    {format(new Date(comment.createdAt), "MMM d, h:mm a")}
                  </span>
                </div>
                <p>{comment.commentText}</p>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
      
      <div className="mt-auto space-y-2">
        <Textarea 
          placeholder="Add a comment..." 
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          className="min-h-[80px]"
          data-testid="input-comment"
          disabled={!permissions.canEditTask(taskId)}
        />
        <Button size="sm" onClick={handlePostComment} disabled={createComment.isPending || !newComment.trim() || !permissions.canEditTask(taskId)} data-testid="button-post-comment">
          {createComment.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "Post Comment"}
        </Button>
      </div>
    </div>
  );
}

function DeleteTaskButton({ id }: { id: number }) {
  const { mutate, isPending } = useDeleteTask();
  const { toast } = useToast();
  const permissions = usePermissions();

  return (
    <Button 
      variant="ghost" 
      size="icon" 
      disabled={isPending || !permissions.isAdmin}
      onClick={() => {
        if (confirm("Are you sure?")) {
          mutate(id, {
            onSuccess: () => toast({ title: "Task deleted" }),
            onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
          });
        }
      }}
      data-testid={`button-delete-${id}`}
    >
      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
    </Button>
  );
}

function WatchButton({ taskId }: { taskId: number }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const { data, isLoading } = useQuery<{ watching: boolean; watcherCount: number }>({
    queryKey: ['/api/tasks', taskId, 'watch'],
    queryFn: async () => {
      const token = localStorage.getItem("token");
      const res = await fetch(`/api/tasks/${taskId}/watch`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to get watch status");
      return res.json();
    },
  });

  const watchMutation = useMutation({
    mutationFn: async (watch: boolean) => {
      const token = localStorage.getItem("token");
      const res = await fetch(`/api/tasks/${taskId}/watch`, {
        method: watch ? 'POST' : 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to update watch status");
      return res.json();
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['/api/tasks', taskId, 'watch'] });
      toast({ 
        title: result.watching ? "Watching task" : "Stopped watching",
        description: result.watching ? "You'll receive email notifications for updates" : "You won't receive notifications for this task"
      });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to update watch status", variant: "destructive" });
    }
  });

  const isWatching = data?.watching ?? false;
  const watcherCount = data?.watcherCount ?? 0;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button 
          variant="ghost" 
          size="icon" 
          disabled={isLoading || watchMutation.isPending}
          onClick={() => watchMutation.mutate(!isWatching)}
          data-testid={`button-watch-${taskId}`}
        >
          {isWatching ? (
            <Eye className="w-4 h-4 text-primary" />
          ) : (
            <EyeOff className="w-4 h-4 text-muted-foreground hover:text-primary" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>{isWatching ? "Unwatch task" : "Watch task"}{watcherCount > 0 && ` (${watcherCount} watching)`}</p>
      </TooltipContent>
    </Tooltip>
  );
}
