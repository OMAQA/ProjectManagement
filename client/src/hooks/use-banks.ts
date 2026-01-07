import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { type InsertBank } from "@shared/schema";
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

export function useBanks(params?: { page?: number, limit?: number }) {
  const queryString = params ? `?page=${params.page}&limit=${params.limit}` : "";
  return useQuery({
    queryKey: [api.banks.list.path, params],
    queryFn: async () => {
      logger.debug('Banks', 'fetchBanks', 'INPUT', JSON.stringify(params));
      try {
        const res = await fetch(api.banks.list.path + queryString, { 
          headers: getAuthHeader(),
          credentials: "include" 
        });
        if (!res.ok) throw new Error("Failed to fetch banks");
        const data = await res.json();
        const parsed = api.banks.list.responses[200].parse(data);
        logger.debug('Banks', 'fetchBanks', 'OUTPUT', `Fetched ${parsed.data.length} banks`);
        return parsed;
      } catch (error) {
        logger.error('Banks', 'fetchBanks', 'ERROR', error);
        throw error;
      }
    },
  });
}

export function useCreateBank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertBank) => {
      logger.debug('Banks', 'createBank', 'INPUT', JSON.stringify(data));
      try {
        const res = await fetch(api.banks.create.path, {
          method: "POST",
          headers: getMutationHeaders(),
          body: JSON.stringify(data),
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to create bank");
        const result = api.banks.create.responses[201].parse(await res.json());
        logger.debug('Banks', 'createBank', 'OUTPUT', `Created bank ${result.bankId}`);
        return result;
      } catch (error) {
        logger.error('Banks', 'createBank', 'ERROR', error);
        throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [api.banks.list.path] }),
  });
}

export function useUpdateBank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: number } & Partial<InsertBank>) => {
      const url = buildUrl(api.banks.update.path, { id });
      const res = await fetch(url, {
        method: "PUT",
        headers: getMutationHeaders(),
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update bank");
      return api.banks.update.responses[200].parse(await res.json());
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [api.banks.list.path] }),
  });
}

export function useDeleteBank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.banks.delete.path, { id });
      const res = await fetch(url, { 
        method: "DELETE", 
        headers: getAuthHeader(),
        credentials: "include" 
      });
      if (!res.ok) throw new Error("Failed to delete bank");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [api.banks.list.path] }),
  });
}
