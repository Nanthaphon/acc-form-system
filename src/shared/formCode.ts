import type { Company, FormSettings } from '../types/schema'

export function usesCompanyFormCode(settings: FormSettings): boolean {
  // undefined also covers an installation that has not applied the migration.
  return settings.companyFormCode === true
    || (settings.companyFormCode === null && /^[GB]/i.test(settings.formCode.trim()))
}

export function resolveFormCode(settings: FormSettings, company: Company | null): string | undefined {
  const base = settings.formCode.trim()
  if (!usesCompanyFormCode(settings)) return settings.formCode
  if (!company?.formCodePrefix || !/^[A-Z]/i.test(base)) return undefined
  return company.formCodePrefix + base.slice(1)
}
