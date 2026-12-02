import { BookOpen, Cpu, Database, HardDrive, ShieldCheck } from 'lucide-react';

export function HelpSupportPage() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Help &amp; Platform Documentation
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Standardized AWS provisioning guardrails, approval workflows, and Terraform module catalog.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
          <Cpu className="h-6 w-6 text-amber-600" />
          <h2 className="text-sm font-bold text-slate-900">EC2 Compute Module</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Provisions private-VPC EC2 nodes with gp3 encrypted EBS volumes and standard IAM instance profiles.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
          <HardDrive className="h-6 w-6 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">S3 Storage Module</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Enforces BlockPublicAcls, versioning tags, and server-side encryption on every bucket request.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
          <Database className="h-6 w-6 text-violet-600" />
          <h2 className="text-sm font-bold text-slate-900">RDS Managed DB</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Supports PostgreSQL, MySQL, MariaDB, and Aurora PostgreSQL inside isolated database subnets.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">
            How Self-Service Provisioning Works (Target Architecture)
          </h2>
        </div>
        <ol className="list-decimal pl-5 space-y-2 text-xs text-slate-600 leading-relaxed">
          <li>
            <strong>Request Submission:</strong> Developers select EC2, S3, or RDS and fill only service-relevant parameters.
          </li>
          <li>
            <strong>Policy &amp; Quota Validation:</strong> Requests are checked against environment quotas and allowed instance SKUs.
          </li>
          <li>
            <strong>Platform Approval:</strong> Cloud Platform Admins approve or reject pending requests with audit trail logging.
          </li>
          <li>
            <strong>Terraform &amp; Worker Execution:</strong> FastAPI dispatches background workers to execute modular Terraform plans, admin-gated applies, and CloudWatch monitoring against AWS.
          </li>
        </ol>
      </section>

      <section className="rounded-2xl border border-blue-200/70 bg-blue-50/60 p-5 flex items-start gap-3">
        <BookOpen className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-900 leading-relaxed">
          <p className="font-bold">Need platform assistance?</p>
          <p className="mt-1">
            Contact the Cloud Platform Engineering team via internal Slack{' '}
            <span className="font-mono font-semibold">#cloudpro-support</span>{' '}
            for custom quota exceptions or VPC CIDR allocations.
          </p>
        </div>
      </section>
    </div>
  );
}
