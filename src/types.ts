export type UserRole = 'ADMIN' | 'STUDENT';

export type ExchangeType = 'BUY' | 'SELL' | 'RENT' | 'BORROW' | 'EXCHANGE' | 'DONATE';

export type ItemCondition = 'Brand New' | 'Like New' | 'Good' | 'Fair' | 'Needs Repair';

export type AvailabilityStatus =
  | 'AVAILABLE'
  | 'PAUSED'
  | 'UNAVAILABLE'
  | 'SOLD'
  | 'EXCHANGED'
  | 'DONATED'
  | 'RENTED';

export type RequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED';

export type ScreenName =
  | 'welcome'
  | 'login'
  | 'home'
  | 'explore'
  | 'categories'
  | 'listing-details'
  | 'create-listing'
  | 'edit-listing'
  | 'my-listings'
  | 'my-requests'
  | 'received-requests'
  | 'messages'
  | 'saved'
  | 'profile'
  | 'edit-profile'
  | 'notifications'
  | 'history'
  | 'sustainability'
  | 'stackmate'
  | 'admin'
  | 'admin-users'
  | 'admin-categories'
  | 'settings'
  | 'offline';

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  branch: string;
  academicYear: string;
  semester: number;
  bio: string;
  preferredLocation: string;
  avatarUrl: string;
  verifiedEmail: boolean;
  isSuspended: boolean;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  color: string;
  is_electronic: number;
  active_count?: number;
}

export interface Listing {
  id: number;
  ownerId: number;
  ownerName: string;
  ownerEmail: string;
  ownerBranch: string;
  ownerYear: string;
  ownerVerified: boolean;
  ownerRating: number | null;
  ownerReviewCount: number;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  categoryColor: string;
  isElectronic: boolean;
  subcategory: string;
  title: string;
  description: string;
  exchangeType: ExchangeType;
  price: number;
  rentalPrice: number;
  rentalDuration: string;
  condition: ItemCondition;
  quantity: number;
  availabilityStatus: AvailabilityStatus;
  branch: string;
  semester: number | null;
  exchangeLocation: string;
  instructions: string;
  viewsCount: number;
  isSeed: boolean;
  isSaved: boolean;
  images: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ExchangeRequestRecord {
  id: number;
  listing_id: number;
  requester_id: number;
  owner_id: number;
  request_type: ExchangeType;
  message: string;
  proposed_price: number | null;
  rental_duration: string;
  start_date: string;
  expected_return_date: string;
  return_confirmed_by_requester: number;
  return_confirmed_by_owner: number;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
  listing_title: string;
  listing_exchange_type: ExchangeType;
  listing_price: number;
  listing_rental_price: number;
  exchange_location: string;
  availability_status: AvailabilityStatus;
  listing_image: string | null;
  requester_name: string;
  requester_branch: string;
  requester_email: string;
  owner_name: string;
  owner_branch: string;
  owner_email: string;
  has_reviewed: number;
}

export interface ConversationSummary {
  id: number;
  listing_id: number | null;
  updated_at: string;
  listing_title: string | null;
  listing_type: ExchangeType | null;
  listing_price: number | null;
  listing_rental_price: number | null;
  listing_image: string | null;
  other_user_id: number;
  other_user_name: string;
  other_user_branch: string;
  other_user_avatar: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name: string;
  content: string;
  is_read: number;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  type: string;
  title: string;
  body: string;
  link_screen: string;
  link_id: number | null;
  is_read: number;
  created_at: string;
}

export interface DashboardSummary {
  totalListings: number;
  activeListings: number;
  pendingRequests: number;
  acceptedRequests: number;
  completedExchanges: number;
  savedCount: number;
  unreadNotifications: number;
  unreadMessages: number;
}

export interface SustainabilityStats {
  resourcesReused: number;
  itemsDonated: number;
  itemsBorrowed: number;
  exchangesCompleted: number;
  electronicItemsRecirculated: number;
  activeCircularListings: number;
  categoryBreakdown: Array<{
    name: string;
    color: string;
    is_electronic: number;
    completed_count: number;
    active_count: number;
  }>;
  recentCompleted: Array<{
    id: number;
    request_type: ExchangeType;
    updated_at: string;
    title: string;
    category_name: string;
    is_electronic: number;
  }>;
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface NavigationTarget {
  screen: ScreenName;
  listingId?: number;
  profileId?: number;
  categorySlug?: string;
  conversationId?: number;
  initialFilters?: {
    q?: string;
    exchangeType?: string;
    category?: string;
    maxPrice?: string;
  };
}
