import { useDashboardStats } from "@/hooks/use-dashboard";
import { LayoutShell } from "@/components/layout-shell";
import { StatCard } from "@/components/stat-card";
import { 
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend 
} from "recharts";
import { Loader2, CheckCircle2, ListTodo, Users, Rocket } from "lucide-react";

const COLORS = ['#6366f1', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

const ChartLegend = ({ data }: { data: { name: string; value: number }[] }) => (
  <div className="mt-4 h-[120px] overflow-y-auto pr-2 custom-scrollbar border-t border-border/30 pt-4">
    <ul className="space-y-2.5">
      {data.map((entry, index) => (
        <li key={`legend-${index}`} className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-3 overflow-hidden">
            <span 
              className="w-3 h-3 rounded-full flex-shrink-0 shadow-sm" 
              style={{ backgroundColor: COLORS[index % COLORS.length] }} 
            />
            <span className="text-muted-foreground truncate" title={entry.name}>
              {entry.name}
            </span>
          </div>
          <span className="font-semibold text-foreground bg-secondary/50 px-2 py-0.5 rounded-md text-xs">{entry.value}</span>
        </li>
      ))}
    </ul>
  </div>
);

export default function Dashboard() {
  const { data: stats, isLoading } = useDashboardStats();

  if (isLoading) {
    return (
      <LayoutShell>
        <div className="flex items-center justify-center h-[calc(100vh-100px)]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </LayoutShell>
    );
  }

  if (!stats) return null;

  return (
    <LayoutShell>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Dashboard</h1>
          <p className="text-muted-foreground mt-2">Overview of project activity and performance.</p>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <StatCard 
            title="Releases This Week" 
            value={stats.releasesThisWeek} 
            icon={Rocket}
            description="Completed releases"
          />
          <StatCard 
            title="Total Active Tasks" 
            value={stats.tasksByStatus.reduce((acc, curr) => acc + curr.value, 0)} 
            icon={ListTodo}
            description="Across all projects"
          />
          <StatCard 
            title="Team Members" 
            value={stats.tasksByPerson.length} 
            icon={Users}
            description="With assigned tasks"
          />
          <StatCard 
            title="Completion Rate" 
            value="92%" 
            icon={CheckCircle2}
            description="Tasks completed on time"
          />
        </div>

        {/* Charts Grid */}
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <div className="glass-card rounded-xl p-6 shadow-sm border border-border/50 flex flex-col">
            <h3 className="font-display font-semibold mb-2">Tasks by Status</h3>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.tasksByStatus}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {stats.tasksByStatus.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                    itemStyle={{ color: 'var(--foreground)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend data={stats.tasksByStatus} />
          </div>

          {/* Priority Chart */}
          <div className="glass-card rounded-xl p-6 shadow-sm border border-border/50 flex flex-col">
            <h3 className="font-display font-semibold mb-2">Tasks by Priority</h3>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.tasksByPriority}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {stats.tasksByPriority.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                    itemStyle={{ color: 'var(--foreground)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend data={stats.tasksByPriority} />
          </div>

          {/* Person Chart */}
          <div className="glass-card rounded-xl p-6 shadow-sm border border-border/50 flex flex-col">
            <h3 className="font-display font-semibold mb-2">Workload Distribution</h3>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.tasksByPerson}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {stats.tasksByPerson.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                    itemStyle={{ color: 'var(--foreground)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend data={stats.tasksByPerson} />
          </div>
        </div>
      </div>
    </LayoutShell>
  );
}
