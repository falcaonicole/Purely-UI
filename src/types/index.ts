export type {
  ExtensionSettings,
  PartialExtensionSettings,
  PreferredSurface,
} from '@/schemas/settings';

export type {
  CreatePageItemInput,
  PageItem,
  PageMetadata,
  UpdatePageItemInput,
  WorkspaceState,
} from '@/schemas/workspace';

export type {
  ExtensionMessage,
  ExtensionMessageType,
  MessageError,
  MessageErrorResponse,
  MessageResponse,
  MessageSuccessResponse,
} from '@/schemas/messages';

export type {
  BlinkitExtractionErrorCode,
  BlinkitExtractionFailure,
  BlinkitExtractionMeta,
  BlinkitExtractionResult,
  BlinkitExtractionSuccess,
  BlinkitProductAttributes,
  BlinkitProductPayload,
  BlinkitProductUrlInfo,
} from '@/schemas/blinkit';

export type {
  ZeptoExtractionErrorCode,
  ZeptoExtractionFailure,
  ZeptoExtractionMeta,
  ZeptoExtractionResult,
  ZeptoExtractionSuccess,
  ZeptoProductAttributes,
  ZeptoProductPayload,
  ZeptoProductStore,
  ZeptoProductUrlInfo,
} from '@/schemas/zepto';

export type {
  AmazonExtractionErrorCode,
  AmazonExtractionFailure,
  AmazonExtractionMeta,
  AmazonExtractionResult,
  AmazonExtractionSuccess,
  AmazonProductAttributes,
  AmazonProductPayload,
  AmazonProductStore,
  AmazonProductUrlInfo,
} from '@/schemas/amazon';
