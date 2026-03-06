import { useAuditLogs } from "@/hooks/use-audit";
import { Loader2, History, ShieldAlert } from "lucide-react";
import { format } from "date-fns";
import { usePermissions } from "@/hooks/use-permissions";
import { LayoutShell } from "@/components/layout-shell";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AuditPage() {
  const { data, isLoading } = useAuditLogs();
  const permissions = usePermissions();

  if (!permissions.isLoading && !permissions.isAdmin) {
    return (
      <LayoutShell>
        <div className="flex flex-col items-center justify-center h-[calc(100vh-200px)] space-y-4">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center text-destructive">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-display font-bold">Access Denied</h2>
          <p className="text-muted-foreground">You do not have permission to view system audit logs.</p>
        </div>
      </LayoutShell>
    );
  }

  return (
    <LayoutShell>
      <div>
        <h1 className="text-3xl font-display font-bold">Audit Logs</h1>
        <p className="text-muted-foreground mt-1">History of changes across the system.</p>
      </div>

      <div className="glass-card rounded-xl overflow-hidden border border-border/50 shadow-sm">
        {isLoading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Field</TableHead>
                <TableHead>Old Value</TableHead>
                <TableHead>New Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.map((log) => (
                <TableRow key={log.auditId} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <History className="w-3 h-3" />
                      {format(new Date(log.changedAt), 'MMM d, yyyy HH:mm')}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{log.changedBy || "System"}</TableCell>
                  <TableCell>
                    <span className="px-2 py-1 rounded-md bg-secondary text-xs font-semibold">{log.entityType} #{log.entityId}</span>
                  </TableCell>
                  <TableCell>{log.fieldName}</TableCell>
                  <TableCell className="text-red-500/80 line-through text-sm max-w-[200px] truncate" title={log.oldValue || ""}>
                    {log.oldValue || "-"}
                  </TableCell>
                  <TableCell className="text-green-600 text-sm max-w-[200px] truncate" title={log.newValue || ""}>
                    {log.newValue || "-"}
                  </TableCell>
                </TableRow>
              ))}
              {data?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    No activity recorded yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </div>
    </LayoutShell>
  );
}
