export type FixtureExperience = {
  company: string;
  role: string;
  location: string;
  startsOn: string;
  endsOn: string | null;
  summaryMd: string;
};

export type FixtureProject = {
  name: string;
  description: string;
  url: string | null;
  repoUrl: string | null;
  tags: string[];
};

export type FixtureCaseStudy = {
  slug: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  published: boolean;
};

export type SiteFixture = {
  email: string;
  name: string;
  password: string;
  subdomain: string;
  domain?: string;
  profile: {
    displayName: string;
    headline: string;
    location: string;
    bioMd: string;
    links?: { label: string; url: string }[];
  };
  experiences: FixtureExperience[];
  projects: FixtureProject[];
  caseStudies: FixtureCaseStudy[];
};
