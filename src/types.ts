export interface ColorConfig {
    fg?: string;
    bg?: string;
}

export interface RuleConfig {
    name: string;
    enabled?: boolean;
    keywords?: string[];
    icon?: string;
    ignoreContrast?: boolean;
    colors?: {
        base?: ColorConfig;
        light?: ColorConfig;
        dark?: ColorConfig;
        hcLight?: ColorConfig;
        hcDark?: ColorConfig;
    };
}