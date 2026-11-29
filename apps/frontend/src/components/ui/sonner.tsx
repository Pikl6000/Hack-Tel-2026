"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      richColors
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--toast-bg)",
          "--normal-text": "var(--toast-text)",
          "--normal-border": "var(--toast-bg)",
          "--success-bg": "var(--tf-toast-success-bg)",
          "--success-text": "var(--tf-toast-success-text)",
          "--success-border": "var(--tf-toast-success-line)",
          "--info-bg": "var(--tf-toast-info-bg)",
          "--info-text": "var(--tf-toast-info-text)",
          "--info-border": "var(--tf-toast-info-line)",
          "--warning-bg": "var(--tf-toast-warning-bg)",
          "--warning-text": "var(--tf-toast-warning-text)",
          "--warning-border": "var(--tf-toast-warning-line)",
          "--error-bg": "var(--tf-toast-warning-bg)",
          "--error-text": "var(--tf-toast-warning-text)",
          "--error-border": "var(--tf-toast-warning-line)",
          "--border-radius": "var(--radius-lg)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !font-semibold !text-[15px] !shadow-[var(--shadow-toast)]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
