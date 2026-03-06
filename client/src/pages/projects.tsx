import { useState, useRef } from "react";
import { Link } from "wouter";
import { useProjects, useCreateProject, useUpdateProject, useDeleteProject } from "@/hooks/use-projects";
import { useBanks } from "@/hooks/use-banks";
import { usePermissions } from "@/hooks/use-permissions";
import { useAttachments, useUploadAttachments, useDeleteAttachment } from "@/hooks/use-attachments";
import { LayoutShell } from "@/components/layout-shell";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Plus, Pencil, Trash2, Loader2, Briefcase, Paperclip, Download, FileText, Image, FileSpreadsheet, Upload, X, AlertCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type Project, type ProjectAttachment } from "@shared/schema";
import { format } from "date-fns";

const projectSchema = z.object({
  projectName: z.string().min(1, "Project name is required"),
  bankId: z.coerce.number().min(1, "Institute is required"),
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
  const [attachmentsProjectId, setAttachmentsProjectId] = useState<number | null>(null);
  const { data: banksData } = useBanks();
  const permissions = usePermissions();

  const handleFilterChange = (bankId: string) => {
    setFilters({ bankId: bankId === "all" ? undefined : bankId });
  };

  return (
    <LayoutShell>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold">Projects</h1>
          <p className="text-muted-foreground mt-1">Track projects across all institutes.</p>
        </div>
        <Button onClick={() => { setEditingProject(null); setIsDialogOpen(true); }} className="btn-gradient" disabled={!permissions.isAdmin}>
          <Plus className="w-4 h-4 mr-2" />
          New Project
        </Button>
      </div>

      <div className="glass-card rounded-xl p-6 border border-border/50 shadow-sm mb-6">
        <div className="flex flex-col sm:flex-row items-end gap-4">
          <div className="space-y-2 w-full sm:w-64">
            <Label className="text-xs">Filter by Institute</Label>
            <Select onValueChange={handleFilterChange} value={filters.bankId || "all"}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="All Institutes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Institutes</SelectItem>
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
                <TableHead>Institute</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>PAF Code</TableHead>
                <TableHead className="text-center">Tasks</TableHead>
                <TableHead className="text-center">Attachments</TableHead>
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
                  <TableCell className="text-center">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8 text-primary"
                      onClick={() => setAttachmentsProjectId(project.projId)}
                      data-testid={`button-attachments-${project.projId}`}
                    >
                      <Paperclip className="w-4 h-4" />
                    </Button>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingProject(project); setIsDialogOpen(true); }} disabled={!permissions.isAdmin}>
                        <Pencil className="w-4 h-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <DeleteProjectButton id={project.projId} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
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

      <AttachmentsModal
        projectId={attachmentsProjectId}
        onClose={() => setAttachmentsProjectId(null)}
      />
    </LayoutShell>
  );
}

function ProjectDialog({ open, onOpenChange, initialData }: { open: boolean, onOpenChange: (open: boolean) => void, initialData: Project | null }) {
  const { toast } = useToast();
  const createMutation = useCreateProject();
  const updateMutation = useUpdateProject();
  const { data: banks } = useBanks(); // Need list of banks for select
  const permissions = usePermissions();
  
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

  const projectType = form.watch("projectType");

  const onSubmit = (data: z.infer<typeof projectSchema>) => {
    const submissionData = {
      ...data,
      pafCode: data.projectType === 'SUPPORT' ? null : (data.pafCode || null)
    };
    if (initialData) {
      updateMutation.mutate({ id: initialData.projId, ...submissionData }, {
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
              <Label>Institute</Label>
              <Controller
                control={form.control}
                name="bankId"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value?.toString()}>
                    <SelectTrigger><SelectValue placeholder="Select Institute" /></SelectTrigger>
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

          {projectType === 'PAF' && (
            <div className="space-y-2">
              <Label>PAF Code</Label>
              <Input {...form.register("pafCode")} placeholder="e.g. PAF-2024-001" />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending || !permissions.isAdmin}>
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
  const permissions = usePermissions();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button 
        variant="ghost" 
        size="icon" 
        disabled={isPending || !permissions.isAdmin}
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

const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg', 'webp'];
const MAX_FILE_SIZE_MB = 10;

function AttachmentsModal({ projectId, onClose }: { projectId: number | null; onClose: () => void }) {
  const { toast } = useToast();
  const { data: attachments, isLoading } = useAttachments(projectId);
  const uploadMutation = useUploadAttachments();
  const deleteMutation = useDeleteAttachment();
  const permissions = usePermissions();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const getFileIcon = (fileType: string) => {
    if (fileType.includes('image')) return <Image className="w-4 h-4" />;
    if (fileType.includes('spreadsheet') || fileType.includes('excel')) return <FileSpreadsheet className="w-4 h-4" />;
    return <FileText className="w-4 h-4" />;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const validateFiles = (files: File[]): string | null => {
    for (const file of files) {
      const fileName = file.name.toLowerCase();
      const hasAllowedExtension = ALLOWED_EXTENSIONS.some(ext => fileName.endsWith(ext));
      
      if (!hasAllowedExtension) {
        return `Invalid file type: ${file.name}. Allowed: PDF, Word, Excel, PNG, JPG, JPEG, WEBP`;
      }
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        return `File too large: ${file.name}. Maximum size: ${MAX_FILE_SIZE_MB}MB`;
      }
    }
    return null;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !projectId) return;

    setValidationError(null);
    const error = validateFiles(files);
    if (error) {
      setValidationError(error);
      return;
    }

    // Simulate progress
    setUploadProgress(10);
    const interval = setInterval(() => {
      setUploadProgress(prev => (prev < 90 ? prev + 10 : prev));
    }, 200);

    uploadMutation.mutate({ projectId, files }, {
      onSuccess: () => {
        clearInterval(interval);
        setUploadProgress(100);
        setTimeout(() => setUploadProgress(0), 1000);
        toast({ title: "Files uploaded successfully" });
        if (fileInputRef.current) fileInputRef.current.value = '';
      },
      onError: (err) => {
        clearInterval(interval);
        setUploadProgress(0);
        toast({ title: "Upload failed", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleDelete = (attachmentId: number) => {
    if (!projectId) return;
    deleteMutation.mutate({ id: attachmentId, projectId }, {
      onSuccess: () => {
        toast({ title: "Attachment deleted" });
      },
      onError: (err) => {
        toast({ title: "Delete failed", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleDownload = (attachmentId: number, fileName: string) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    
    // Direct browser download is instant as it doesn't wait to buffer the whole file into memory/blob
    const url = `/api/attachments/${attachmentId}/download?token=${token}`;
    const link = document.createElement('a');
    link.href = url;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Dialog open={!!projectId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg min-h-[400px] flex flex-col">
        <DialogHeader className="flex-none">
          <DialogTitle>Project Attachments</DialogTitle>
          <DialogDescription>
            Upload and manage files for this project.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4 flex-1 flex flex-col overflow-hidden">
          <div className="flex flex-col gap-2 flex-none">
            <Label>Upload Files</Label>
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 h-10">
                <Input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileSelect}
                  className="flex-1 h-9"
                  disabled={uploadMutation.isPending || !permissions.isAdmin}
                  data-testid="input-file-upload"
                />
              </div>
              
              {uploadProgress > 0 && (
                <div className="w-full space-y-1 mt-1">
                  <div className="flex justify-between text-[10px] font-medium text-muted-foreground">
                    <span>{uploadProgress === 100 ? 'Complete' : 'Uploading...'}</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary transition-all duration-300 ease-in-out" 
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
            
            <p className="text-[11px] text-muted-foreground leading-tight">
              Allowed: PDF, Word, Excel, PNG, JPG, JPEG, WEBP. Max 10MB per file.
            </p>
            {validationError && (
              <div className="flex items-center gap-2 text-[11px] text-destructive font-medium">
                <AlertCircle className="w-3.5 h-3.5" />
                {validationError}
              </div>
            )}
          </div>

          <div className="border-t pt-4 flex-1 flex flex-col overflow-hidden">
            <Label className="mb-2 block flex-none">Existing Attachments</Label>
            {isLoading ? (
              <div className="flex justify-center items-center py-8 flex-1">
                <Loader2 className="w-6 h-6 animate-spin text-primary/60" />
              </div>
            ) : attachments && attachments.length > 0 ? (
              <ScrollArea className="flex-1 pr-3">
                <div className="space-y-2 pb-2">
                  {attachments.map((attachment) => (
                    <div 
                      key={attachment.attachmentId} 
                      className="flex items-start justify-between p-2.5 rounded-md bg-muted/30 hover:bg-muted/50 border border-transparent hover:border-border/50 transition-all gap-3 group"
                      data-testid={`attachment-${attachment.attachmentId}`}
                    >
                      <div className="flex items-start gap-2.5 flex-1 min-w-0 overflow-hidden">
                        <div className="mt-0.5 p-1.5 rounded bg-background border border-border/50 text-muted-foreground group-hover:text-primary transition-colors flex-none">
                          {getFileIcon(attachment.fileType)}
                        </div>
                        <div className="flex-1 min-w-0 py-0.5 overflow-hidden">
                          <p className="text-sm font-medium break-all leading-snug">
                            {attachment.fileName}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5 font-medium opacity-80">
                            {formatFileSize(attachment.fileSize)} • {format(new Date(attachment.uploadedAt), 'MMM d, yyyy')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-none self-center pl-2">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8 hover:bg-background hover:text-primary border border-transparent hover:border-border/50"
                          onClick={() => handleDownload(attachment.attachmentId, attachment.fileName)}
                          data-testid={`button-download-${attachment.attachmentId}`}
                        >
                          <Download className="w-4 h-4" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/5 border border-transparent hover:border-destructive/20"
                          onClick={() => handleDelete(attachment.attachmentId)}
                          disabled={deleteMutation.isPending || !permissions.isAdmin}
                          data-testid={`button-delete-${attachment.attachmentId}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <div className="flex flex-col items-center justify-center py-10 flex-1 text-center opacity-60">
                <Paperclip className="w-8 h-8 mb-2 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">
                  No attachments yet.
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="mt-4 flex-none border-t pt-4">
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto">Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
