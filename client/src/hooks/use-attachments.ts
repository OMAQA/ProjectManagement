import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest, getQueryFn } from "@/lib/queryClient";
import type { ProjectAttachment } from "@shared/schema";

export function useAttachments(projectId: number | null) {
  return useQuery<ProjectAttachment[]>({
    queryKey: ['/api/projects', projectId, 'attachments'],
    queryFn: getQueryFn({ on401: "returnNull" }),
    enabled: !!projectId,
  });
}

export function useUploadAttachments() {
  return useMutation({
    mutationFn: async ({ projectId, files }: { projectId: number; files: File[] }) => {
      const formData = new FormData();
      files.forEach(file => formData.append('files', file));
      
      const token = localStorage.getItem("token");
      const res = await fetch(`/api/projects/${projectId}/attachments`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        body: formData,
      });
      
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Upload failed');
      }
      
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['/api/projects', variables.projectId, 'attachments'] });
    },
  });
}

export function useDeleteAttachment() {
  return useMutation({
    mutationFn: async ({ id, projectId }: { id: number; projectId: number }) => {
      await apiRequest('DELETE', `/api/attachments/${id}`);
      return { id, projectId };
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['/api/projects', variables.projectId, 'attachments'] });
    },
  });
}
