import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon?: React.ElementType;
  className?: string;
  trend?: "up" | "down" | "neutral";
}

export function StatCard({ title, value, description, icon: Icon, className, trend }: StatCardProps) {
  return (
    <Card className={cn("glass-card overflow-hidden hover:translate-y-[-2px] transition-transform duration-300", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        {Icon && <Icon className="h-4 w-4 text-primary" />}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold font-display">{value}</div>
        {description && (
          <p className="text-xs text-muted-foreground mt-1">
            {description}
          </p>
        )}
      </CardContent>
      <div className="h-1 w-full bg-gradient-to-r from-transparent via-primary/20 to-transparent mt-2" />
    </Card>
  );
}
