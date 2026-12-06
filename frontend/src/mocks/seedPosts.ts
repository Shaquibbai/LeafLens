import eggplantBorerImg from '../assets/photos/eggplant-borer.jpg'
import mustardAphidImg from '../assets/photos/mustard-aphid.jpg'
import potatoFieldContextImg from '../assets/photos/potato-field-context.jpg'
import potatoLateBlightImg from '../assets/photos/potato-late-blight.jpg'
import potatoLeafUndersideImg from '../assets/photos/potato-leaf-underside.jpg'
import riceAmanHarvestImg from '../assets/photos/rice-aman-harvest.jpg'
import type { AdminAuditLogEntry, ContentDeletionSource } from '../types/admin'
import type { AuthUser, UserSummary } from '../types/auth'
import type {
  ConsultantAssessment,
  ConsultantConfirmation,
  PostComment,
  PostImage,
  PostLocation,
  PostStatus,
  PostStatusHistoryEntry,
} from '../types/post'
import { SEED_USERS } from './seedUsers'

function toUserSummary(userId: string): UserSummary {
  const user: AuthUser = SEED_USERS.find((u) => u.id === userId) ?? SEED_USERS[0]
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    districtId: user.districtId,
    districtName: user.districtName,
    specialization: user.specialization,
    designation: user.designation,
    organization: user.organization,
    yearsExperience: user.yearsExperience,
    serviceDistrictId: user.serviceDistrictId,
    serviceDistrictName: user.serviceDistrictName,
    verifiedAt: user.verifiedAt,
    avatarUrl: user.avatarUrl,
  }
}

export interface StoredPostRecord {
  id: string
  authorId: string
  cropId: string
  cropName: string
  location: PostLocation
  description?: string | null
  status: PostStatus
  images: PostImage[]
  helpfulUserIds: string[]
  seeTooUserIds: string[]
  baseHelpfulCount: number
  baseSeeTooCount: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  deletedBy: ContentDeletionSource | null
}

export interface StoredCommentRecord extends PostComment {
  deletedAt: string | null
  deletedBy: ContentDeletionSource | null
}

export interface StoredReportRecord {
  id: string
  targetType: 'POST' | 'COMMENT'
  targetId: string
  postId: string
  reporterId: string
  reason: string
  details?: string | null
  status: 'PENDING' | 'DISMISSED' | 'REMOVED'
  reviewedByAdminId?: string | null
  reviewedByAdminName?: string | null
  reviewedAt?: string | null
  resolutionNote?: string | null
  createdAt: string
}

export const SEED_POSTS: StoredPostRecord[] = [
  {
    id: 'LL-2481',
    authorId: 'user-farmer-karim',
    cropId: 'potato',
    cropName: 'Potato',
    location: {
      divisionId: 'BD50',
      divisionName: 'Rajshahi',
      districtId: 'BD5010',
      districtName: 'Bogura',
      upazilaId: 'BD50100094',
      upazilaName: 'Shibganj',
      latitude: 25.0167,
      longitude: 89.3167,
    },
    description:
      'Dark wet patches after three foggy mornings. Spots started on the lower leaves in the east corner. By this morning about one row in five shows them. The variety is the same across the whole plot.',
    status: 'SUSPECTED',
    images: [
      {
        id: 'img-2481-1',
        url: potatoLateBlightImg,
        mimeType: 'image/jpeg',
        fileSize: 394654,
        displayOrder: 1,
        altText: 'Close-up of dark water-soaked lesion on potato leaf',
      },
      {
        id: 'img-2481-2',
        url: potatoLeafUndersideImg,
        mimeType: 'image/jpeg',
        fileSize: 412530,
        displayOrder: 2,
        altText: 'Potato leaflet showing fungal sporulation on blade',
      },
      {
        id: 'img-2481-3',
        url: potatoFieldContextImg,
        mimeType: 'image/jpeg',
        fileSize: 1022180,
        displayOrder: 3,
        altText: 'Potato crop field rows on a foggy morning in Bangladesh',
      },
    ],
    helpfulUserIds: [],
    seeTooUserIds: [],
    baseHelpfulCount: 18,
    baseSeeTooCount: 6,
    createdAt: '2026-12-05T07:40:00+06:00',
    updatedAt: '2026-12-05T07:40:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'LL-2476',
    authorId: 'user-farmer-rahima',
    cropId: 'mustard',
    cropName: 'Mustard',
    location: {
      divisionId: 'BD50',
      divisionName: 'Rajshahi',
      districtId: 'BD5069',
      districtName: 'Natore',
      upazilaId: 'BD50690091',
      upazilaName: 'Singra',
      latitude: null,
      longitude: null,
    },
    description:
      'Clusters on the flowering stems. Grey-green insects packed around the buds. Leaves nearby feel sticky.',
    status: 'CONFIRMED',
    images: [
      {
        id: 'img-2476-1',
        url: mustardAphidImg,
        mimeType: 'image/jpeg',
        fileSize: 785648,
        displayOrder: 1,
        altText: 'Mustard aphid colonizing a yellow flowering mustard bud',
      },
    ],
    helpfulUserIds: [],
    seeTooUserIds: [],
    baseHelpfulCount: 42,
    baseSeeTooCount: 11,
    createdAt: '2026-12-04T16:15:00+06:00',
    updatedAt: '2026-12-04T18:10:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'LL-2469',
    authorId: 'user-farmer-sujon',
    cropId: 'rice',
    cropName: 'Rice',
    location: {
      divisionId: 'BD45',
      divisionName: 'Mymensingh',
      districtId: 'BD4589',
      districtName: 'Sherpur',
      upazilaId: 'BD45890070',
      upazilaName: 'Nalitabari',
      latitude: null,
      longitude: null,
    },
    description:
      'Aman harvest is nearly done on our side. Dry weather helped, though some late-cut bundles near the canal show spotted panicles—sharing for anyone checking grain quality.',
    status: 'SUSPECTED',
    images: [
      {
        id: 'img-2469-1',
        url: riceAmanHarvestImg,
        mimeType: 'image/jpeg',
        fileSize: 813804,
        displayOrder: 1,
        altText: 'Farmers harvesting mature rice paddy in Bangladesh',
      },
    ],
    helpfulUserIds: [],
    seeTooUserIds: [],
    baseHelpfulCount: 27,
    baseSeeTooCount: 2,
    createdAt: '2026-12-02T11:20:00+06:00',
    updatedAt: '2026-12-02T11:20:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'LL-2464',
    authorId: 'user-farmer-rahima',
    cropId: 'eggplant',
    cropName: 'Eggplant',
    location: {
      divisionId: 'BD50',
      divisionName: 'Rajshahi',
      districtId: 'BD5069',
      districtName: 'Natore',
      upazilaId: 'BD50690091',
      upazilaName: 'Singra',
      latitude: null,
      longitude: null,
    },
    description:
      'Small holes in two young brinjal fruits. Split one open and found a pinkish borer larva inside near the seeds.',
    status: 'SUSPECTED',
    images: [
      {
        id: 'img-2464-1',
        url: eggplantBorerImg,
        mimeType: 'image/jpeg',
        fileSize: 465143,
        displayOrder: 1,
        altText: 'Eggplant fruit opened to show brinjal fruit and shoot borer damage',
      },
    ],
    helpfulUserIds: [],
    seeTooUserIds: [],
    baseHelpfulCount: 15,
    baseSeeTooCount: 4,
    createdAt: '2026-11-30T09:45:00+06:00',
    updatedAt: '2026-11-30T09:45:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'LL-2459',
    authorId: 'user-farmer-karim',
    cropId: 'potato',
    cropName: 'Potato',
    location: {
      divisionId: 'BD55',
      divisionName: 'Rangpur',
      districtId: 'BD5527',
      districtName: 'Dinajpur',
      upazilaId: 'BD55270010',
      upazilaName: 'Birampur',
      latitude: null,
      longitude: null,
    },
    description:
      'Lower canopy leaves turning dull grey-brown across two seedbeds after cool nights.',
    status: 'REVIEW_REQUIRED',
    images: [
      {
        id: 'img-2459-1',
        url: potatoFieldContextImg,
        mimeType: 'image/jpeg',
        fileSize: 1022180,
        displayOrder: 1,
        altText: 'Potato crop field in misty morning conditions',
      },
    ],
    helpfulUserIds: [],
    seeTooUserIds: [],
    baseHelpfulCount: 11,
    baseSeeTooCount: 3,
    createdAt: '2026-11-28T08:15:00+06:00',
    updatedAt: '2026-11-28T13:20:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
]

export const SEED_CONFIRMATIONS: ConsultantConfirmation[] = [
  {
    id: 'conf-2476-1',
    postId: 'LL-2476',
    consultant: toUserSummary('user-consultant-nusrat'),
    diseaseId: 'mustard-aphid',
    diseaseName: 'Mustard aphid',
    remarks:
      'Confirmed as mustard aphid. Count affected stems in a few spots and take that to your Upazila Agriculture Office before choosing any treatment.',
    confirmedAt: '2026-12-04T18:10:00+06:00',
    isCurrent: true,
  },
]

export const SEED_ASSESSMENTS: ConsultantAssessment[] = [
  {
    id: 'assess-2481-1',
    postId: 'LL-2481',
    consultant: toUserSummary('user-consultant-nusrat'),
    action: 'KEEP_SUSPECTED',
    remarks:
      'The pattern is consistent with late blight, but please share a clear close-up of the fresh leaf underside at dawn before I confirm. Meanwhile avoid overhead watering and do not move wet foliage between plots.',
    createdAt: '2026-12-05T09:05:00+06:00',
  },
  {
    id: 'assess-2459-1',
    postId: 'LL-2459',
    consultant: toUserSummary('user-consultant-tanvir'),
    action: 'REQUEST_MORE_PHOTOS',
    remarks:
      'The wide field photo shows general canopy stress, but please add a sharp close-up of an affected single leaf (top and underside) so we can distinguish late blight from early blight.',
    createdAt: '2026-11-28T13:20:00+06:00',
  },
]

export const SEED_STATUS_HISTORY: PostStatusHistoryEntry[] = [
  {
    id: 'hist-2481-1',
    postId: 'LL-2481',
    oldStatus: null,
    newStatus: 'SUSPECTED',
    changedByUserId: 'user-farmer-karim',
    changedByName: 'Abdul Karim',
    reason: 'Farmer published observation',
    createdAt: '2026-12-05T07:40:00+06:00',
  },
  {
    id: 'hist-2476-1',
    postId: 'LL-2476',
    oldStatus: null,
    newStatus: 'SUSPECTED',
    changedByUserId: 'user-farmer-rahima',
    changedByName: 'Rahima Begum',
    reason: 'Farmer published observation',
    createdAt: '2026-12-04T16:15:00+06:00',
  },
  {
    id: 'hist-2476-2',
    postId: 'LL-2476',
    oldStatus: 'SUSPECTED',
    newStatus: 'CONFIRMED',
    changedByUserId: 'user-consultant-nusrat',
    changedByName: 'Dr. Nusrat Jahan',
    reason: 'Confirmed by verified consultant as Mustard aphid',
    createdAt: '2026-12-04T18:10:00+06:00',
  },
  {
    id: 'hist-2469-1',
    postId: 'LL-2469',
    oldStatus: null,
    newStatus: 'SUSPECTED',
    changedByUserId: 'user-farmer-sujon',
    changedByName: 'Sujon Mia',
    reason: 'Farmer published observation',
    createdAt: '2026-12-02T11:20:00+06:00',
  },
  {
    id: 'hist-2464-1',
    postId: 'LL-2464',
    oldStatus: null,
    newStatus: 'SUSPECTED',
    changedByUserId: 'user-farmer-rahima',
    changedByName: 'Rahima Begum',
    reason: 'Farmer published observation',
    createdAt: '2026-11-30T09:45:00+06:00',
  },
  {
    id: 'hist-2459-1',
    postId: 'LL-2459',
    oldStatus: null,
    newStatus: 'SUSPECTED',
    changedByUserId: 'user-farmer-karim',
    changedByName: 'Abdul Karim',
    reason: 'Farmer published observation',
    createdAt: '2026-11-28T08:15:00+06:00',
  },
  {
    id: 'hist-2459-2',
    postId: 'LL-2459',
    oldStatus: 'SUSPECTED',
    newStatus: 'REVIEW_REQUIRED',
    changedByUserId: 'user-consultant-tanvir',
    changedByName: 'Tanvir Hasan',
    reason: 'Verified consultant requested additional photographs',
    createdAt: '2026-11-28T13:20:00+06:00',
  },
]

export const SEED_COMMENTS: StoredCommentRecord[] = [
  {
    id: 'comm-2481-1',
    postId: 'LL-2481',
    author: toUserSummary('user-farmer-salma'),
    body: 'Same in my plot across the canal since yesterday.',
    createdAt: '2026-12-05T08:15:00+06:00',
    updatedAt: '2026-12-05T08:15:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'comm-2481-2',
    postId: 'LL-2481',
    author: toUserSummary('user-farmer-jahid'),
    body: 'Check early morning for white growth under the leaf.',
    createdAt: '2026-12-05T08:35:00+06:00',
    updatedAt: '2026-12-05T08:35:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'comm-2481-3',
    postId: 'LL-2481',
    author: toUserSummary('user-farmer-karim'),
    body: 'I will take closer underside photos at dawn tomorrow.',
    createdAt: '2026-12-05T09:15:00+06:00',
    updatedAt: '2026-12-05T09:15:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
  {
    id: 'comm-2476-1',
    postId: 'LL-2476',
    author: toUserSummary('user-farmer-karim'),
    body: 'Seeing a few clusters on border mustard rows here in Bogura too.',
    createdAt: '2026-12-04T19:00:00+06:00',
    updatedAt: '2026-12-04T19:00:00+06:00',
    deletedAt: null,
    deletedBy: null,
  },
]

export const SEED_CONTENT_FLAGS: StoredReportRecord[] = [
  {
    id: 'rep-seed-1',
    targetType: 'POST',
    targetId: 'LL-2469',
    postId: 'LL-2469',
    reporterId: 'user-farmer-salma',
    reason: 'Other moderation issue',
    details: 'Looks like a harvest update rather than an urgent disease case.',
    status: 'PENDING',
    createdAt: '2026-12-04T10:20:00+06:00',
  },
  {
    id: 'rep-seed-2',
    targetType: 'COMMENT',
    targetId: 'comm-2481-2',
    postId: 'LL-2481',
    reporterId: 'user-farmer-salma',
    reason: 'Duplicate or fabricated observation',
    details: 'Checking comment queue visibility for moderators.',
    status: 'DISMISSED',
    reviewedByAdminId: 'user-admin-staff',
    reviewedByAdminName: 'Mahmudul Haque',
    reviewedAt: '2026-12-05T11:00:00+06:00',
    resolutionNote: 'Helpful diagnostic advice consistent with field symptoms.',
    createdAt: '2026-12-05T09:30:00+06:00',
  },
]

export const SEED_AUDIT_LOGS: AdminAuditLogEntry[] = [
  {
    id: 'audit-seed-1',
    actorUserId: 'user-admin-staff',
    actorName: 'Mahmudul Haque',
    actorRole: 'ADMIN',
    action: 'CONSULTANT_APPLICATION_APPROVED',
    entityType: 'CONSULTANT_APPLICATION',
    entityId: 'app-consultant-3',
    targetLabel: 'Dr. Nusrat Jahan (nusrat@leaflens.demo)',
    beforeValue: 'PENDING',
    afterValue: 'APPROVED (CONSULTANT)',
    outcome: 'Succeeded',
    details: 'Approved consultant verification and activated verified service district Rajshahi.',
    createdAt: '2025-01-10T07:15:00.000Z',
  },
  {
    id: 'audit-seed-2',
    actorUserId: 'user-admin-staff',
    actorName: 'Mahmudul Haque',
    actorRole: 'ADMIN',
    action: 'CONSULTANT_APPLICATION_REJECTED',
    entityType: 'CONSULTANT_APPLICATION',
    entityId: 'app-consultant-4',
    targetLabel: 'Kamrul Hasan (kamrul.rejected@leaflens.demo)',
    beforeValue: 'PENDING',
    afterValue: 'REJECTED',
    reason:
      'Supporting accreditation from an authorized agricultural extension, research, or academic institution is required.',
    outcome: 'Succeeded',
    details:
      'Rejected application: Supporting accreditation from an authorized agricultural extension, research, or academic institution is required.',
    createdAt: '2026-11-20T09:10:00.000Z',
  },
  {
    id: 'audit-seed-3',
    actorUserId: 'user-admin-staff',
    actorName: 'Mahmudul Haque',
    actorRole: 'ADMIN',
    action: 'MODERATION_FLAG_DISMISSED',
    entityType: 'CONTENT_FLAG',
    entityId: 'rep-seed-2',
    targetLabel: 'Comment comm-2481-2 on LL-2481',
    beforeValue: 'PENDING',
    afterValue: 'DISMISSED',
    reason: 'Helpful diagnostic advice consistent with field symptoms.',
    outcome: 'Succeeded',
    details: 'Helpful diagnostic advice consistent with field symptoms.',
    createdAt: '2026-12-05T11:00:00+06:00',
  },
]
