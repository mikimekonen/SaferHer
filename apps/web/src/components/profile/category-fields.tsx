'use client';
import { useTranslations } from 'next-intl';
import { USER_CATEGORIES, type UserCategory, type CategoryDetails } from '@safeher/shared';
import { Input, Label } from '@/components/ui/input';

const fields: Record<UserCategory, Array<keyof CategoryDetails>> = {
  UNIVERSITY_STUDENT: ['institution', 'fieldOfStudy', 'studyLevel', 'campusArea'],
  COLLEGE_STUDENT: ['institution', 'fieldOfStudy', 'studyLevel', 'campusArea'],
  EMPLOYED: ['organization', 'jobCategory', 'workplaceArea'],
  SELF_EMPLOYED: ['businessName', 'businessCategory'],
  ENTREPRENEUR: ['businessName', 'businessCategory'],
  JOB_SEEKER: [], OTHER: [],
};

export function CategoryFields({ category, details, onChange }: {
  category: UserCategory | null;
  details: CategoryDetails | null;
  onChange: (category: UserCategory | null, details: CategoryDetails | null) => void;
}) {
  const t = useTranslations('category');
  return <div className="space-y-3">
    <div className="space-y-1.5">
      <Label htmlFor="user-category">{t('title')}</Label>
      <select id="user-category" className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3" value={category ?? ''}
        onChange={(e) => onChange((e.target.value || null) as UserCategory | null, null)}>
        <option value="">{t('choose')}</option>
        {USER_CATEGORIES.map((c) => <option key={c} value={c}>{t('options.' + c)}</option>)}
      </select>
    </div>
    {category ? fields[category]?.map((field) => <div key={field} className="space-y-1.5">
      <Label htmlFor={'category-' + field}>{t('fields.' + field)}</Label>
      <Input id={'category-' + field} maxLength={100} value={details?.[field] ?? ''}
        onChange={(e) => onChange(category, { ...details, [field]: e.target.value })} />
    </div>) : null}
  </div>;
}
