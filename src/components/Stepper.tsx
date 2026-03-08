'use client';

import { cn } from '@/lib/utils';

interface StepperProps {
  steps: { id: number; label: string; description?: string; displayStep: number; chip?: string }[];
  currentStep: number;
  onStepClick: (step: number) => void;
}

export function Stepper({ steps, currentStep, onStepClick }: StepperProps) {
  return (
    <div className="rounded-xl border bg-white p-3 shadow-sm">
      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-5">
        {steps.map((step) => (
          <button
            key={step.id}
            onClick={() => onStepClick(step.id)}
            className={cn(
              'rounded-lg border px-3 py-2 text-left text-sm transition',
              currentStep === step.id
                ? 'border-blue-300 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            )}
          >
            <div className="font-medium">Step {step.displayStep}</div>
            <div>{step.label}</div>
            {step.description ? <div className="mt-1 text-xs text-slate-500">{step.description}</div> : null}
            {step.chip ? <div className="mt-1 text-xs text-slate-500">{step.chip}</div> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
