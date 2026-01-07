import { useState } from "react";
import { useTasks, useCreateTask, useUpdateTask, useDeleteTask, useTaskComments, useCreateComment } from "@/hooks/use-tasks";
import { useProjects } from "@/hooks/use-projects";
import { useUsers } from "@/hooks/use-users";
import { LayoutShell } from "@/components/layout-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Plus, Pencil, Trash2, Loader2, Calendar, MessageSquare, Rocket } from "lucide-react";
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
  taskStatus: z.enum(["Open", "In Progress", "On Hold", "Completed"]),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  releaseDate: z.string().optional(),
});

interface TaskFilters {
  priority?: string;
  status?: string;
  projectId?: string;
  bankId?: string;
  assignedTo?: string;
}

export default function TasksPage() {
  const [filters, setFilters] = useState<TaskFilters>(() => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("projectId");
    const bankId = params.get("bankId");
    return {
      projectId: projectId || undefined,
      bankId: bankId || undefined
    };
  });
  const { data, isLoading } = useTasks(filters);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [commentingTaskId, setCommentingTaskId] = useState<number | null>(null);
  const { data: projects } = useProjects();

  const handleFilterChange = (key: keyof TaskFilters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value === "all" ? undefined : value }));
  };

  const getPriorityColor = (p: string) => {
    switch(p) {
      case 'Critical': return 'bg-red-100 text-red-700 border-red-200';
      case 'High': return 'bg-orange-100 text-orange-700 border-orange-200';
      case 'Medium': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
      default: return 'bg-green-100 text-green-700 border-green-200';
    }
  };

  const getStatusColor = (s: string) => {
    switch(s) {
      case 'Completed': return 'bg-green-500/10 text-green-600';
      case 'In Progress': return 'bg-blue-500/10 text-blue-600';
      case 'On Hold': return 'bg-gray-500/10 text-gray-600';
      default: return 'bg-slate-500/10 text-slate-600';
    }
  };

  return (
    <LayoutShell>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold">Tasks</h1>
          <p className="text-muted-foreground mt-1">Manage deliverables and timelines.</p>
        </div>
        <Button onClick={() => { setEditingTask(null); setIsDialogOpen(true); }} className="btn-gradient">
          <Plus className="w-4 h-4 mr-2" />
          New Task
        </Button>
      </div>

      <div className="glass-card rounded-xl p-6 border border-border/50 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="space-y-2">
            <Label className="text-xs">Priority</Label>
            <Select onValueChange={(v) => handleFilterChange("priority", v)} value={filters.priority || "all"}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Priorities" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Priorities</SelectItem>
                <SelectItem value="Low">Low</SelectItem>
                <SelectItem value="Medium">Medium</SelectItem>
                <SelectItem value="High">High</SelectItem>
                <SelectItem value="Critical">Critical</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Status</Label>
            <Select onValueChange={(v) => handleFilterChange("status", v)} value={filters.status || "all"}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Open">Open</SelectItem>
                <SelectItem value="In Progress">In Progress</SelectItem>
                <SelectItem value="On Hold">On Hold</SelectItem>
                <SelectItem value="Completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Project</Label>
            <Select onValueChange={(v) => handleFilterChange("projectId", v)} value={filters.projectId || "all"}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Projects" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Projects</SelectItem>
                {projects?.data.map(p => (
                  <SelectItem key={p.projId} value={p.projId.toString()}>{p.projectName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Assigned To</Label>
            <Input 
              placeholder="Search user..." 
              className="h-9" 
              value={filters.assignedTo || ""}
              onChange={(e) => handleFilterChange("assignedTo", e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button 
              variant="outline" 
              className="w-full h-9" 
              onClick={() => setFilters({})}
            >
              Clear Filters
            </Button>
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
                <TableHead>Project</TableHead>
                <TableHead>Assigned To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Release Date</TableHead>
                <TableHead>Comments</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.map((task) => (
                <TableRow key={task.taskId} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="font-medium max-w-[300px] truncate" title={task.taskDescription}>
                    {task.taskDescription}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{task.projectName}</TableCell>
                  <TableCell>
                    {task.assignedTo ? (
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                          {task.assignedTo.substring(0, 2).toUpperCase()}
                        </div>
                        <span className="text-sm">{task.assignedTo}</span>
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
                    {task.dueDate ? (
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <Calendar className="w-3 h-3" />
                        {format(new Date(task.dueDate), 'MMM d')}
                      </div>
                    ) : "-"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {task.releaseDate ? (
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <Rocket className="w-3 h-3" />
                        {format(new Date(task.releaseDate), 'MMM d')}
                      </div>
                    ) : "-"}
                  </TableCell>
                  <TableCell>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="px-2 py-0 h-7 gap-1.5 hover:bg-primary/5 text-primary"
                      onClick={() => setCommentingTaskId(task.taskId)}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {task.commentCount > 0 ? task.commentCount : "Add"}
                    </Button>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingTask(task); setIsDialogOpen(true); }}>
                        <Pencil className="w-4 h-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <DeleteTaskButton id={task.taskId} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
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
    } : undefined
  });

  const onSubmit = (data: z.infer<typeof taskSchema>) => {
    const submissionData = {
      ...data,
      assignedTo: data.assignedTo === "unassigned" ? null : data.assignedTo
    };
    if (initialData) {
      updateMutation.mutate({ id: initialData.taskId, ...submissionData }, {
        onSuccess: () => {
          toast({ title: "Task updated" });
          onOpenChange(false);
          form.reset();
        }
      });
    } else {
      createMutation.mutate(submissionData as any, {
        onSuccess: () => {
          toast({ title: "Task created" });
          onOpenChange(false);
          form.reset();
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4">
          <form id="task-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea {...form.register("taskDescription")} placeholder="What needs to be done?" className="h-24" />
              {form.formState.errors.taskDescription && <p className="text-xs text-destructive">{form.formState.errors.taskDescription.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>Project</Label>
              <Controller
                control={form.control}
                name="projectId"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value?.toString()}>
                    <SelectTrigger><SelectValue placeholder="Select Project" /></SelectTrigger>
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
                      <SelectTrigger><SelectValue placeholder="Select User" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {users?.map(user => (
                          <SelectItem key={user.userId} value={user.email}>{user.fullName} ({user.email})</SelectItem>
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
                      <SelectTrigger><SelectValue /></SelectTrigger>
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
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Open">Open</SelectItem>
                        <SelectItem value="In Progress">In Progress</SelectItem>
                        <SelectItem value="On Hold">On Hold</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
               <div className="space-y-2">
                <Label>Due Date</Label>
                <Input type="date" {...form.register("dueDate")} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date</Label>
                <Input type="date" {...form.register("startDate")} />
              </div>
              <div className="space-y-2">
                <Label>Release Date</Label>
                <Input type="date" {...form.register("releaseDate")} />
              </div>
            </div>

            <div className="flex justify-start pt-4">
              <Button type="submit" className="w-full" disabled={createMutation.isPending || updateMutation.isPending}>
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
        />
        <Button size="sm" onClick={handlePostComment} disabled={createComment.isPending || !newComment.trim()}>
          {createComment.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "Post Comment"}
        </Button>
      </div>
    </div>
  );
}

function DeleteTaskButton({ id }: { id: number }) {
  const { mutate, isPending } = useDeleteTask();
  const { toast } = useToast();

  return (
    <Button 
      variant="ghost" 
      size="icon" 
      disabled={isPending}
      onClick={() => {
        if (confirm("Are you sure?")) {
          mutate(id, {
            onSuccess: () => toast({ title: "Task deleted" })
          });
        }
      }}
    >
      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
    </Button>
  );
}
