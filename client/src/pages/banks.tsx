import { useState } from "react";
import { Link } from "wouter";
import { useBanks, useCreateBank, useUpdateBank, useDeleteBank } from "@/hooks/use-banks";
import { usePermissions } from "@/hooks/use-permissions";
import { LayoutShell } from "@/components/layout-shell";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Pencil, Trash2, Loader2, Building2, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

const bankSchema = z.object({
  bankName: z.string().min(1, "Institute name is required"),
  bugTrackerUrl: z.string().url("Must be a valid URL").optional().nullable().or(z.literal("")),
});

export default function BanksPage() {
  const { data, isLoading } = useBanks();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<{ id: number; name: string; bugTrackerUrl?: string | null } | null>(null);
  const permissions = usePermissions();

  return (
    <LayoutShell>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold">Institutes</h1>
          <p className="text-muted-foreground mt-1">Manage partner institutes and their projects.</p>
        </div>
        <Button onClick={() => { setEditingBank(null); setIsDialogOpen(true); }} className="btn-gradient" disabled={!permissions.isAdmin}>
          <Plus className="w-4 h-4 mr-2" />
          Add Institute
        </Button>
      </div>

      <div className="glass-card rounded-xl overflow-hidden border border-border/50 shadow-sm">
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Institute Name</TableHead>
                <TableHead className="text-center">Bug Tracker</TableHead>
                <TableHead className="text-center">Projects</TableHead>
                <TableHead className="text-center">Tasks</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.map((bank) => (
                <TableRow key={bank.bankId} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="font-medium">
                    <Link href={`/projects?bankId=${bank.bankId}`}>
                      <div className="flex items-center gap-3 cursor-pointer hover:text-primary transition-colors">
                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                          <Building2 className="w-4 h-4" />
                        </div>
                        {bank.bankName}
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="text-center">
                    {bank.bugTrackerUrl ? (
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        asChild
                        className="hover-elevate active-elevate-2 text-primary"
                        data-testid={`button-bug-tracker-${bank.bankId}`}
                      >
                        <a 
                          href={bank.bugTrackerUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </Button>
                    ) : (
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        disabled 
                        className="text-muted-foreground opacity-50 cursor-not-allowed"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Button>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="px-2 py-1 rounded-md bg-secondary text-xs font-semibold">{bank.projectsCount}</span>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="px-2 py-1 rounded-md bg-secondary text-xs font-semibold">{bank.tasksCount}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingBank({ id: bank.bankId, name: bank.bankName, bugTrackerUrl: bank.bugTrackerUrl }); setIsDialogOpen(true); }} disabled={!permissions.isAdmin}>
                        <Pencil className="w-4 h-4 text-muted-foreground hover:text-primary" />
                      </Button>
                      <DeleteBankButton id={bank.bankId} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                    No institutes found. Add your first one above.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <BankDialog 
        open={isDialogOpen} 
        onOpenChange={setIsDialogOpen} 
        initialData={editingBank} 
      />
    </LayoutShell>
  );
}

function BankDialog({ open, onOpenChange, initialData }: { open: boolean, onOpenChange: (open: boolean) => void, initialData: { id: number, name: string, bugTrackerUrl?: string | null } | null }) {
  const { toast } = useToast();
  const createMutation = useCreateBank();
  const updateMutation = useUpdateBank();
  const permissions = usePermissions();
  
  const form = useForm<z.infer<typeof bankSchema>>({
    resolver: zodResolver(bankSchema),
    defaultValues: { bankName: "", bugTrackerUrl: "" },
    values: initialData ? { bankName: initialData.name, bugTrackerUrl: initialData.bugTrackerUrl || "" } : undefined,
  });

  const onSubmit = (data: z.infer<typeof bankSchema>) => {
    if (initialData) {
      updateMutation.mutate({ id: initialData.id, ...data }, {
        onSuccess: () => {
          toast({ title: "Institute updated successfully" });
          onOpenChange(false);
          form.reset();
        }
      });
    } else {
      createMutation.mutate(data, {
        onSuccess: () => {
          toast({ title: "Institute created successfully" });
          onOpenChange(false);
          form.reset();
        }
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initialData ? "Edit Institute" : "Add New Institute"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label>Institute Name</Label>
            <Input {...form.register("bankName")} placeholder="e.g. Chase Bank" data-testid="input-bank-name" />
            {form.formState.errors.bankName && <p className="text-xs text-destructive">{form.formState.errors.bankName.message}</p>}
          </div>
          <div className="space-y-2">
            <Label>Bug Tracker URL</Label>
            <Input {...form.register("bugTrackerUrl")} placeholder="https://bugs.example.com" data-testid="input-bug-tracker-url" />
            {form.formState.errors.bugTrackerUrl && <p className="text-xs text-destructive">{form.formState.errors.bugTrackerUrl.message}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending || !permissions.isAdmin}>
              {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Institute
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteBankButton({ id }: { id: number }) {
  const { mutate, isPending } = useDeleteBank();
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
            <DialogTitle>Delete Institute</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this institute? This will permanently delete all projects and tasks associated with this institute. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button 
              variant="destructive" 
              onClick={() => {
                mutate(id, {
                  onSuccess: () => {
                    toast({ title: "Institute deleted successfully" });
                    setIsOpen(false);
                  },
                  onError: (err) => toast({ title: "Delete Failed", description: err.message, variant: "destructive" })
                });
              }}
              disabled={isPending}
            >
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Institute
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
