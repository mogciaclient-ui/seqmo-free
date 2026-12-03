import { notFound } from 'next/navigation';
import { companyDetails } from '../../../lib/companies.mjs';
import { idPattern } from '../../../lib/assessment.mjs';
import { CompanyWorkspace } from '../../company-workspace';

export const dynamic='force-dynamic';
export default async function Company({ params }) {
  const {id}=await params;
  if (!idPattern.test(id)) notFound();
  const data=await companyDetails(id);
  if (!data)notFound();
  return <CompanyWorkspace data={data} />;
}
