import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { type InsertTask, type InsertTaskComment } from "@shared/schema";
import { logger } from "@/lib/logger";

interface TaskFilters {
  priority?: string[] | string;
  status?: string[] | string;
  projectId?: string[] | string;
  bankId?: string[] | string;
  assignedTo?: string[] | string;
  releaseStartDate?: string;
  releaseEndDate?: string;
  startDateFrom?: string;
  startDateTo?: string;
}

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

export function useTasks(filters?: TaskFilters) {
  const queryParams = new URLSearchParams();
  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        if (Array.isArray(value)) {
          if (value.length > 0) {
            queryParams.set(key, value.join(','));
          }
        } else {
          queryParams.set(key, value as string);
        }
      }
    });
  }
  
  const url = `${api.tasks.list.path}?${queryParams.toString()}`;

  return useQuery({
    queryKey: [api.tasks.list.path, filters],
    queryFn: async () => {
      logger.debug('Tasks', 'fetchTasks', 'INPUT', JSON.stringify(filters));
      try {
        const res = await fetch(url, { 
          headers: getAuthHeader(),
          credentials: "include" 
        });
        if (!res.ok) throw new Error("Failed to fetch tasks");
        const data = await res.json();
        const parsed = api.tasks.list.responses[200].parse(data);
        logger.debug('Tasks', 'fetchTasks', 'OUTPUT', `Fetched ${parsed.data.length} tasks`);
        return parsed;
      } catch (error) {
        logger.error('Tasks', 'fetchTasks', 'ERROR', String(error));
        throw error;
      }
    },
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertTask) => {
      logger.debug('Tasks', 'createTask', 'INPUT', JSON.stringify(data));
      try {
        const res = await fetch(api.tasks.create.path, {
          method: "POST",
          headers: getMutationHeaders(),
          body: JSON.stringify(data),
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to create task");
        const result = api.tasks.create.responses[201].parse(await res.json());
        logger.debug('Tasks', 'createTask', 'OUTPUT', `Created task ${result.taskId}`);
        return result;
      } catch (error) {
        logger.error('Tasks', 'createTask', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.dashboard.stats.path] });
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: number } & Partial<InsertTask>) => {
      logger.debug('Tasks', 'updateTask', 'INPUT', JSON.stringify({ id, ...data }));
      try {
        const url = buildUrl(api.tasks.update.path, { id });
        const res = await fetch(url, {
          method: "PUT",
          headers: getMutationHeaders(),
          body: JSON.stringify(data),
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to update task");
        const result = api.tasks.update.responses[200].parse(await res.json());
        logger.debug('Tasks', 'updateTask', 'OUTPUT', `Updated task ${id}`);
        return result;
      } catch (error) {
        logger.error('Tasks', 'updateTask', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.dashboard.stats.path] });
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      logger.debug('Tasks', 'deleteTask', 'INPUT', id.toString());
      try {
        const url = buildUrl(api.tasks.delete.path, { id });
        const res = await fetch(url, { 
          method: "DELETE", 
          headers: getAuthHeader(),
          credentials: "include" 
        });
        if (!res.ok) throw new Error("Failed to delete task");
        logger.debug('Tasks', 'deleteTask', 'OUTPUT', `Deleted task ${id}`);
      } catch (error) {
        logger.error('Tasks', 'deleteTask', 'ERROR', String(error));
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.dashboard.stats.path] });
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.banks.list.path] });
    },
  });
}

// Comments hooks
export function useTaskComments(taskId: number) {
  return useQuery({
    queryKey: [api.comments.list.path, taskId],
    queryFn: async () => {
      const url = buildUrl(api.comments.list.path, { taskId });
      const res = await fetch(url, { 
        headers: getAuthHeader(),
        credentials: "include" 
      });
      if (!res.ok) throw new Error("Failed to fetch comments");
      return api.comments.list.responses[200].parse(await res.json());
    },
    enabled: !!taskId,
  });
}

export function useCreateComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, data }: { taskId: number, data: { commentText: string } }) => {
      const url = buildUrl(api.comments.create.path, { taskId });
      const res = await fetch(url, {
        method: "POST",
        headers: getMutationHeaders(),
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to post comment");
      return api.comments.create.responses[201].parse(await res.json());
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ 
        queryKey: [api.comments.list.path, variables.taskId] 
      });
    },
  });
}
