/**
 * Generates a concise editorial heading for feed cards and detail pages.
 * Rule: use the first sentence of the description when present; otherwise
 * generate a clear heading from the crop and location.
 */
export function generatePostHeading(params: {
  description?: string | null
  cropName: string
  upazilaName: string
  districtName: string
}): string {
  const trimmed = params.description?.trim() ?? ''
  if (trimmed.length > 0) {
    const firstSentenceMatch = trimmed.match(/^[^.!?\n]+/)
    const candidate = (firstSentenceMatch?.[0] ?? trimmed).trim()
    if (candidate.length > 88) {
      return `${candidate.slice(0, 85).trimEnd()}...`
    }
    return candidate
  }

  return `${params.cropName} observation in ${params.upazilaName}, ${params.districtName}`
}
