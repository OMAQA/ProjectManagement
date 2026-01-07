import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { type InsertProject } from "@shared/schema";
import { logger } from "@/lib/logger";

function getAuthHeader(): Record<string, string> {
  const token = localStorage.getItem("token");
  if (token) {
    return { "Authorization": `Bearer ${token}` };
  }
  return {};
}

function getMutationHeaders(): Record<string, string> {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

export function useProjects(params?: { bankId?: string }) {
  const queryParams = new URLSearchParams();
  if (params?.bankId) queryParams.set("bankId", params.bankId);
  
  const url = `${api.projects.list.path}?${queryParams.toString()}`;

  return useQuery({
    queryKey: [api.projects.list.path, params],
    queryFn: async () => {
      logger.debug('Projects', 'fetchProjects', 'INPUT', JSON.stringify(params));
      try {
        const res = await fetch(url, { 
          headers: getAuthHeader(),
          credentials: "include" 
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || "Failed to fetch projects");
        }
        const data = await res.json();
        const parsed = api.projects.list.responses[200].parse(data);
        logger.debug('Projects', 'fetchProjects', 'OUTPUT', `Fetched ${parsed.data.length} projects`);
        return parsed;
      } catch (error) {
        logger.error('Projects', 'fetchProjects', 'ERROR', String(error));
        throw error;
      }
    },
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertProject) => {
      logger.debug('Projects', 'createProject', 'INPUT', JSON.stringify(data));
      try {
        const res = await fetch(api.projects.create.path, {
          method: "POST",
          headers: getMutationHeaders(),
          body: JSON.stringify(data),
          credentials: "include",
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || "Failed to create project");
        }
        const result = api.projects.create.responses[201].parse(await res.json());
        logger.debug('Projects', 'createProject', 'OUTPUT', `Created project ${result.projId}`);
        return result;
      } catch (error) {
        logger.error('Projects', 'createProject', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: number } & Partial<InsertProject>) => {
      logger.debug('Projects', 'updateProject', 'INPUT', JSON.stringify({ id, ...data }));
      try {
        const url = buildUrl(api.projects.update.path, { id });
        const res = await fetch(url, {
          method: "PUT",
          headers: getMutationHeaders(),
          body: JSON.stringify(data),
          credentials: "include",
        });
        if (!res.ok) {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const errData = await res.json();
            throw new Error(errData.message || "Failed to update project");
          } else {
            const text = await res.text();
            throw new Error(`Server error (${res.status}): ${text.slice(0, 100)}`);
          }
        }
        const dataJson = await res.json();
        const result = api.projects.update.responses[200].parse(dataJson);
        logger.debug('Projects', 'updateProject', 'OUTPUT', `Updated project ${id}`);
        return result;
      } catch (error) {
        logger.error('Projects', 'updateProject', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      logger.debug('Projects', 'deleteProject', 'INPUT', id.toString());
      try {
        const url = buildUrl(api.projects.delete.path, { id });
        const res = await fetch(url, { 
          method: "DELETE", 
          headers: getAuthHeader(),
          credentials: "include" 
        });
        if (!res.ok) {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const errData = await res.json();
            throw new Error(errData.message || "Failed to delete project");
          } else {
            const text = await res.text();
            throw new Error(`Server error (${res.status}): ${text.slice(0, 100)}`);
          }
        }
        logger.debug('Projects', 'deleteProject', 'OUTPUT', `Deleted project ${id}`);
      } catch (error) {
        logger.error('Projects', 'deleteProject', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}
