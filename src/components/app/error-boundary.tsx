import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { reportLovableError } from "@/lib/lovable-error-reporting";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
  boundaryName?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Granular React Error Boundary for fault isolation and graceful degradation.
 * Prevents localized widget/chart failures from crashing an entire route.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    const boundary = this.props.boundaryName ?? "react_section_boundary";
    logger.error("ui_boundary_caught", {
      boundary,
      message: error.message,
      componentStack: info.componentStack?.slice(0, 500),
    });
    reportLovableError(error, { boundary });
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div role="alert" className="paper flex flex-col items-start gap-3 p-5">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <AlertTriangle aria-hidden="true" className="size-5 text-destructive" />
          {this.props.fallbackTitle ?? "This section could not be displayed."}
        </p>
        <p className="text-sm text-muted-foreground">
          {this.props.fallbackDescription ??
            "An unexpected rendering issue occurred. You can retry this section without reloading the page."}
        </p>
        <Button type="button" variant="outline" onClick={this.handleReset}>
          <RefreshCw aria-hidden="true" /> Try again
        </Button>
      </div>
    );
  }
}
