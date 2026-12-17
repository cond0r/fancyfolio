import { Callout } from './callout';
import { PublishedImage } from './image';
import { Metric } from './metric';

export const views = { callout: Callout, metric: Metric };

export const publishedViews = { ...views, image: PublishedImage };
