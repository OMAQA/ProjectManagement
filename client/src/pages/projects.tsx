import { useState } from "react";
import { Link } from "wouter";
import { useProjects, useCreateProject, useUpdateProject, useDeleteProject } from "@/hooks/use-projects";
import { useBanks } from "@/hooks/use-banks";
import { LayoutShell } from "@/components/layout-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, Trash2, Loader2, Briefcase } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type Project } from "@shared/schema";

const projectSchema = z.object({
  projectName: z.string().min(1, "Project name is required"),
  bankId: z.coerce.number().min(1, "Bank is required"),
  pafCode: z.string().optional(),
  projectType: z.enum(["PAF", "SUPPORT"]),
});

export default function ProjectsPage() {
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const bankId = params.get("bankId");
    return { bankId: bankId || undefined };
  });
  const { data, isLoading } = useProjects({ bankId: filters.bankId });
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const { data: banksData } = useBanks();

  const handleFilterChange = (bankId: string) => {
    setFilters({ bankId: bankId === "all" ? undefined : bankId });
  };

  return (
    <LayoutShell>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold">Projects</h1>
          <p className="text-muted-foreground mt-1">Track projects across all banks.</p>
        </div>
        <Button onClick={() => { setEditingProject(null); setIsDialogOpen(true); }} className="btn-gradient">
          <Plus className="w-4 h-4 mr-2" />
          New Project
        </Button>
      </div>

      <div className="glass-card rounded-xl p-6 border border-border/50 shadow-sm mb-6">
        <div className="flex flex-col sm:flex-row items-end gap-4">
          <div className="space-y-2 w-full sm:w-64">
            <Label className="text-xs">Filter by Bank</Label>
            <Select onValueChange={handleFilterChange} value={filters.bankId || "all"}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="All Banks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Banks</SelectItem>
                {banksData?.data.map((bank) => (
                  <SelectItem key={bank.bankId} value={bank.bankId.toString()}>
                    {bank.bankName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button 
            variant="outline" 
            className="h-9"
            onClick={() => setFilters({ bankId: undefined })}
          >
            Clear
          </Button>
        </div>
      </div>

      <div className="glass-card rounded-xl overflow-hidden border border-border/50 shadow-sm">
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Project Name</TableHead>
                <TableHead>Bank</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>PAF Code</TableHead>
                <TableHead className="text-center">Tasks</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.map((project) => (
                <TableRow key={project.projId} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="font-medium">
                    <Link href={`/tasks?projectId=${project.projId}`}>
                      <div className="flex items-center gap-3 cursor-pointer hover:text-primary transition-colors">
                        <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center text-accent-foreground">
                          <Briefcase className="w-4 h-4" />
                        </div>
                        {project.projectName}
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell>{project.bankName}</TableCell>
                  <TableCell>
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold ${project.projectType === 'PAF' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                      {project.projectType}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">{project.pafCode || "-"}</TableCell>
                  <TableCell className="text-center">
                    <span className="px-2 py-1 rounded-md bg-secondary text-xs font-semibold">{project.tasksCount}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingProject(project); setIsDialogOpen(true); }}>
                        <Pencil className="w-4 h-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <DeleteProjectButton id={project.projId} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    No projects found. Create one to get started.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <ProjectDialog 
        open={isDialogOpen} 
        onOpenChange={setIsDialogOpen} 
        initialData={editingProject} 
      />
    </LayoutShell>
  );
}

function ProjectDialog({ open, onOpenChange, initialData }: { open: boolean, onOpenChange: (open: boolean) => void, initialData: Project | null }) {
  const { toast } = useToast();
  const createMutation = useCreateProject();
  const updateMutation = useUpdateProject();
  const { data: banks } = useBanks(); // Need list of banks for select
  
  const form = useForm<z.infer<typeof projectSchema>>({
    resolver: zodResolver(projectSchema),
    defaultValues: { projectName: "", projectType: "PAF", pafCode: "" },
    values: initialData ? {
      projectName: initialData.projectName,
      bankId: initialData.bankId,
      projectType: initialData.projectType as "PAF" | "SUPPORT",
      pafCode: initialData.pafCode || ""
    } : undefined
  });

  const onSubmit = (data: z.infer<typeof projectSchema>) => {
    if (initialData) {
      updateMutation.mutate({ id: initialData.projId, ...data }, {
        onSuccess: () => {
          toast({ title: "Project updated" });
          onOpenChange(false);
          form.reset();
        },
        onError: (err) => {
          toast({ title: "Update Failed", description: err.message, variant: "destructive" });
        }
      });
    } else {
      createMutation.mutate(data, {
        onSuccess: () => {
          toast({ title: "Project created" });
          onOpenChange(false);
          form.reset();
        },
        onError: (err) => {
          toast({ title: "Creation Failed", description: err.message, variant: "destructive" });
        }
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initialData ? "Edit Project" : "New Project"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Bank</Label>
              <Controller
                control={form.control}
                name="bankId"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value?.toString()}>
                    <SelectTrigger><SelectValue placeholder="Select Bank" /></SelectTrigger>
                    <SelectContent>
                      {banks?.data.map(bank => (
                        <SelectItem key={bank.bankId} value={bank.bankId.toString()}>{bank.bankName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.bankId && <p className="text-xs text-destructive">{form.formState.errors.bankId.message}</p>}
            </div>
            
            <div className="space-y-2">
              <Label>Type</Label>
              <Controller
                control={form.control}
                name="projectType"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PAF">PAF</SelectItem>
                      <SelectItem value="SUPPORT">SUPPORT</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Project Name</Label>
            <Input {...form.register("projectName")} placeholder="e.g. Migration Q1" />
            {form.formState.errors.projectName && <p className="text-xs text-destructive">{form.formState.errors.projectName.message}</p>}
          </div>

          <div className="space-y-2">
            <Label>PAF Code</Label>
            <Input {...form.register("pafCode")} placeholder="e.g. PAF-2024-001" />
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
              {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Project
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteProjectButton({ id }: { id: number }) {
  const { mutate, isPending } = useDeleteProject();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button 
        variant="ghost" 
        size="icon" 
        disabled={isPending}
        onClick={() => setIsOpen(true)}
      >
        <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this project? This action cannot be undone and all tasks associated with this project will also be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button 
              variant="destructive" 
              onClick={() => {
                mutate(id, {
                  onSuccess: () => {
                    toast({ title: "Project deleted" });
                    setIsOpen(false);
                  },
                  onError: (err) => toast({ title: "Delete Failed", description: err.message, variant: "destructive" })
                });
              }}
              disabled={isPending}
            >
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
