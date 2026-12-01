import { redirect } from 'next/navigation';
export default async function PreviousCompanyPage({ params }) {
  const {id}=await params;
  redirect(`/feerhearing/${id}`);
}
