export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      asked_pages: {
        Row: {
          first_asked: string;
          last_asked: string;
          page: string;
          times: number;
          url: string;
        };
        Insert: {
          first_asked?: string;
          last_asked?: string;
          page: string;
          times?: number;
          url: string;
        };
        Update: {
          first_asked?: string;
          last_asked?: string;
          page?: string;
          times?: number;
          url?: string;
        };
        Relationships: [];
      };
      hidden_shops: {
        Row: {
          hidden_at: string;
          shop: string;
          why: string;
        };
        Insert: {
          hidden_at?: string;
          shop: string;
          why: string;
        };
        Update: {
          hidden_at?: string;
          shop?: string;
          why?: string;
        };
        Relationships: [];
      };
      kept_days: {
        Row: {
          day: string;
          received_at: string;
          row_list: string | null;
          seal: string;
          stamp: string | null;
          stamped_at: string | null;
        };
        Insert: {
          day: string;
          received_at?: string;
          row_list?: string | null;
          seal: string;
          stamp?: string | null;
          stamped_at?: string | null;
        };
        Update: {
          day?: string;
          received_at?: string;
          row_list?: string | null;
          seal?: string;
          stamp?: string | null;
          stamped_at?: string | null;
        };
        Relationships: [];
      };
      kept_rows: {
        Row: {
          claims: string | null;
          day: string;
          kind: string;
          line: string;
          n: number;
          page: string;
          said: string | null;
          shop: string;
          status: number | null;
        };
        Insert: {
          claims?: string | null;
          day: string;
          kind: string;
          line: string;
          n: number;
          page: string;
          said?: string | null;
          shop: string;
          status?: number | null;
        };
        Update: {
          claims?: string | null;
          day?: string;
          kind?: string;
          line?: string;
          n?: number;
          page?: string;
          said?: string | null;
          shop?: string;
          status?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "kept_rows_day_fkey";
            columns: ["day"];
            isOneToOne: false;
            referencedRelation: "kept_days";
            referencedColumns: ["day"];
          },
        ];
      };
      kept_words: {
        Row: {
          id: string;
          words: string;
        };
        Insert: {
          id: string;
          words: string;
        };
        Update: {
          id?: string;
          words?: string;
        };
        Relationships: [];
      };
      shop_visits: {
        Row: {
          at: string;
          kept_at: string;
          shop: string;
          visit: Json;
        };
        Insert: {
          at: string;
          kept_at?: string;
          shop: string;
          visit: Json;
        };
        Update: {
          at?: string;
          kept_at?: string;
          shop?: string;
          visit?: Json;
        };
        Relationships: [];
      };
      page_seals: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          list_id: number | null;
          page: string;
          sha256: string;
          stamp: string | null;
          stamped_at: string | null;
          statement: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          id: string;
          kind: string;
          list_id?: number | null;
          page: string;
          sha256: string;
          stamp?: string | null;
          stamped_at?: string | null;
          statement: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          list_id?: number | null;
          page?: string;
          sha256?: string;
          stamp?: string | null;
          stamped_at?: string | null;
          statement?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "page_seals_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "seal_lists";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_checks: {
        Row: {
          asked_at: string;
          caller: string | null;
          client: string | null;
          days_held: number;
          id: number;
          page: string;
          route: string;
        };
        Insert: {
          asked_at?: string;
          caller?: string | null;
          client?: string | null;
          days_held: number;
          id?: never;
          page: string;
          route: string;
        };
        Update: {
          asked_at?: string;
          caller?: string | null;
          client?: string | null;
          days_held?: number;
          id?: never;
          page?: string;
          route?: string;
        };
        Relationships: [];
      };
      seal_lists: {
        Row: {
          id: number;
          list: string;
          stamp: string;
          stamped_at: string;
        };
        Insert: {
          id?: never;
          list: string;
          stamp: string;
          stamped_at: string;
        };
        Update: {
          id?: never;
          list?: string;
          stamp?: string;
          stamped_at?: string;
        };
        Relationships: [];
      };
      sealed_orders: {
        Row: {
          cents: number;
          created_at: string;
          day: string | null;
          id: string;
          page: string;
          paid_at: string | null;
          session: string | null;
          url: string;
        };
        Insert: {
          cents: number;
          created_at?: string;
          day?: string | null;
          id: string;
          page: string;
          paid_at?: string | null;
          session?: string | null;
          url: string;
        };
        Update: {
          cents?: number;
          created_at?: string;
          day?: string | null;
          id?: string;
          page?: string;
          paid_at?: string | null;
          session?: string | null;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sealed_orders_day_fkey";
            columns: ["day"];
            isOneToOne: false;
            referencedRelation: "kept_days";
            referencedColumns: ["day"];
          },
        ];
      };
      shop_captures: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          page: string;
          page_sha256: string;
          sha256: string;
          shop: string;
          source: string;
          stamp: string;
          stamped_at: string;
          statement: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          kind: string;
          page: string;
          page_sha256: string;
          sha256: string;
          shop: string;
          source: string;
          stamp: string;
          stamped_at: string;
          statement: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          page?: string;
          page_sha256?: string;
          sha256?: string;
          shop?: string;
          source?: string;
          stamp?: string;
          stamped_at?: string;
          statement?: string;
        };
        Relationships: [];
      };
      evidence_plans: {
        Row: {
          status: string;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          status: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      api_keys: {
        Row: {
          created_at: string;
          id: string;
          key_hash: string;
          last_four: string;
          last_used_at: string | null;
          name: string;
          prefix: string;
          revoked_at: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          key_hash: string;
          last_four: string;
          last_used_at?: string | null;
          name?: string;
          prefix: string;
          revoked_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_hash?: string;
          last_four?: string;
          last_used_at?: string | null;
          name?: string;
          prefix?: string;
          revoked_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      attribution_touches: {
        Row: {
          account_id: string | null;
          channel: string | null;
          client: string | null;
          created_at: string;
          directory: string | null;
          id: string;
          invitation_id: string | null;
          key_id: string | null;
          kind: string;
          occurred_at: string;
          referrer_host: string | null;
          utm_campaign: string | null;
          utm_medium: string | null;
          utm_source: string | null;
        };
        Insert: {
          account_id?: string | null;
          client?: string | null;
          created_at?: string;
          directory?: string | null;
          id?: string;
          invitation_id?: string | null;
          key_id?: string | null;
          kind: string;
          occurred_at?: string;
          referrer_host?: string | null;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Update: {
          account_id?: string | null;
          client?: string | null;
          created_at?: string;
          directory?: string | null;
          id?: string;
          invitation_id?: string | null;
          key_id?: string | null;
          kind?: string;
          occurred_at?: string;
          referrer_host?: string | null;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          created_at: string;
          id: number;
          meta: Json;
          target: string | null;
        };
        Insert: {
          action: string;
          actor?: string | null;
          created_at?: string;
          id?: number;
          meta?: Json;
          target?: string | null;
        };
        Update: {
          action?: string;
          actor?: string | null;
          created_at?: string;
          id?: number;
          meta?: Json;
          target?: string | null;
        };
        Relationships: [];
      };
      checkout_attempts: {
        Row: {
          user_id: string;
          id: string;
          plan_id: string;
          price_id: string;
          price_cents: number;
          terms: Json;
          session_id: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          id?: string;
          plan_id: string;
          price_id: string;
          price_cents: number;
          terms: Json;
          session_id?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          id?: string;
          plan_id?: string;
          price_id?: string;
          price_cents?: number;
          terms?: Json;
          session_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checkout_attempts_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_receipts: {
        Row: {
          position: number;
          event_id: string;
          kind: string;
          resource_id: string;
          user_id: string;
          customer_id: string;
          subscription_id: string | null;
          recorded_at: string;
        };
        Insert: {
          position?: never;
          event_id: string;
          kind: string;
          resource_id: string;
          user_id: string;
          customer_id: string;
          subscription_id?: string | null;
          recorded_at?: string;
        };
        Update: {
          position?: never;
          event_id?: string;
          kind?: string;
          resource_id?: string;
          user_id?: string;
          customer_id?: string;
          subscription_id?: string | null;
          recorded_at?: string;
        };
        Relationships: [];
      };
      check_captures: {
        Row: {
          captured_at: string;
          check_id: string;
          email_accepted_at: string | null;
          email: string;
          id: string;
        };
        Insert: {
          captured_at?: string;
          check_id: string;
          email_accepted_at?: string | null;
          email: string;
          id?: string;
        };
        Update: {
          captured_at?: string;
          check_id?: string;
          email_accepted_at?: string | null;
          email?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "check_captures_check_id_fkey";
            columns: ["check_id"];
            isOneToOne: false;
            referencedRelation: "domain_checks";
            referencedColumns: ["id"];
          },
        ];
      };
      domain_checks: {
        Row: {
          captured_at: string;
          checked_at: string;
          checker_version: number | null;
          detail: string | null;
          envelope_hash: string;
          failure_reason: string | null;
          host: string;
          http_status: number | null;
          id: string;
          method: string;
          readable: boolean;
        };
        Insert: {
          captured_at?: string;
          checked_at: string;
          checker_version?: number | null;
          detail?: string | null;
          envelope_hash: string;
          failure_reason?: string | null;
          host: string;
          http_status?: number | null;
          id?: string;
          method?: string;
          readable: boolean;
        };
        Update: {
          captured_at?: string;
          checked_at?: string;
          checker_version?: number | null;
          detail?: string | null;
          envelope_hash?: string;
          failure_reason?: string | null;
          host?: string;
          http_status?: number | null;
          id?: string;
          method?: string;
          readable?: boolean;
        };
        Relationships: [];
      };
      founding_entries: {
        Row: {
          account_id: string | null;
          claimed_at: string | null;
          created_at: string;
          id: string;
          input: string;
          input_kind: string;
          interface: string;
          real_input: boolean;
          result: Json | null;
          run_id: string | null;
          source: string;
          stores: string;
          submitted_at: string | null;
          trusted: boolean;
          use_case: string;
        };
        Insert: {
          account_id?: string | null;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          input: string;
          input_kind: string;
          interface: string;
          real_input: boolean;
          result?: Json | null;
          run_id?: string | null;
          source?: string;
          stores?: string;
          submitted_at?: string | null;
          trusted: boolean;
          use_case?: string;
        };
        Update: {
          account_id?: string | null;
          claimed_at?: string | null;
          created_at?: string;
          id?: string;
          input?: string;
          input_kind?: string;
          interface?: string;
          real_input?: boolean;
          result?: Json | null;
          run_id?: string | null;
          source?: string;
          stores?: string;
          submitted_at?: string | null;
          trusted?: boolean;
          use_case?: string;
        };
        Relationships: [];
      };
      founding_page_views: {
        Row: {
          day: string;
          ip_hash: string;
        };
        Insert: {
          day: string;
          ip_hash: string;
        };
        Update: {
          day?: string;
          ip_hash?: string;
        };
        Relationships: [];
      };
      founding_runs: {
        Row: {
          cost_usd: number;
          created_at: string;
          day: string;
          domain: string | null;
          id: string;
          ip_hash: string;
          status: string;
        };
        Insert: {
          cost_usd?: number;
          created_at?: string;
          day?: string;
          domain?: string | null;
          id?: string;
          ip_hash: string;
          status?: string;
        };
        Update: {
          cost_usd?: number;
          created_at?: string;
          day?: string;
          domain?: string | null;
          id?: string;
          ip_hash?: string;
          status?: string;
        };
        Relationships: [];
      };
      golden_eval_runs: {
        Row: {
          adversarial_rejection: number | null;
          calibration_version: string | null;
          created_at: string;
          ece: number | null;
          id: string;
          n: number | null;
          notes: string | null;
          precision_at_gate: number | null;
          precision_wilson_low: number | null;
          recall_gtin: number | null;
          recall_jsonld: number | null;
          recall_shopify: number | null;
          split: string | null;
        };
        Insert: {
          adversarial_rejection?: number | null;
          calibration_version?: string | null;
          created_at?: string;
          ece?: number | null;
          id?: string;
          n?: number | null;
          notes?: string | null;
          precision_at_gate?: number | null;
          precision_wilson_low?: number | null;
          recall_gtin?: number | null;
          recall_jsonld?: number | null;
          recall_shopify?: number | null;
          split?: string | null;
        };
        Update: {
          adversarial_rejection?: number | null;
          calibration_version?: string | null;
          created_at?: string;
          ece?: number | null;
          id?: string;
          n?: number | null;
          notes?: string | null;
          precision_at_gate?: number | null;
          precision_wilson_low?: number | null;
          recall_gtin?: number | null;
          recall_jsonld?: number | null;
          recall_shopify?: number | null;
          split?: string | null;
        };
        Relationships: [];
      };
      growth_events: {
        Row: {
          account_id: string | null;
          id: string;
          occurred_at: string;
          source: string;
          type: string;
        };
        Insert: {
          account_id?: string | null;
          id?: string;
          occurred_at?: string;
          source?: string;
          type: string;
        };
        Update: {
          account_id?: string | null;
          id?: string;
          occurred_at?: string;
          source?: string;
          type?: string;
        };
        Relationships: [];
      };
      internal_accounts: {
        Row: {
          account_id: string;
          added_at: string;
          added_by: string | null;
          class: string;
        };
        Insert: {
          account_id: string;
          added_at?: string;
          added_by?: string | null;
          class: string;
        };
        Update: {
          account_id?: string;
          added_at?: string;
          added_by?: string | null;
          class?: string;
        };
        Relationships: [];
      };
      internal_keys: {
        Row: {
          added_at: string;
          class: string;
          key_id: string;
        };
        Insert: {
          added_at?: string;
          class: string;
          key_id: string;
        };
        Update: {
          added_at?: string;
          class?: string;
          key_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "internal_keys_key_id_fkey";
            columns: ["key_id"];
            isOneToOne: true;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount_cents: number;
          created_at: string;
          currency: string;
          hosted_url: string | null;
          id: string;
          pdf_url: string | null;
          period_end: string | null;
          period_start: string | null;
          status: string;
          stripe_invoice_id: string | null;
          user_id: string;
        };
        Insert: {
          amount_cents: number;
          created_at?: string;
          currency?: string;
          hosted_url?: string | null;
          id?: string;
          pdf_url?: string | null;
          period_end?: string | null;
          period_start?: string | null;
          status: string;
          stripe_invoice_id?: string | null;
          user_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          hosted_url?: string | null;
          id?: string;
          pdf_url?: string | null;
          period_end?: string | null;
          period_start?: string | null;
          status?: string;
          stripe_invoice_id?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      observations: {
        Row: {
          cohort: string;
          confidence: number | null;
          cost_usd: number;
          domain: string;
          envelope_hash: string;
          failure_reason: string | null;
          http_status: number | null;
          id: string;
          method: string;
          observed_at: string;
          readable: boolean;
          robots_allowed: boolean;
          run_id: string;
          target: string;
        };
        Insert: {
          cohort: string;
          confidence?: number | null;
          cost_usd?: number;
          domain: string;
          envelope_hash: string;
          failure_reason?: string | null;
          http_status?: number | null;
          id?: string;
          method?: string;
          observed_at?: string;
          readable: boolean;
          robots_allowed: boolean;
          run_id: string;
          target: string;
        };
        Update: {
          cohort?: string;
          confidence?: number | null;
          cost_usd?: number;
          domain?: string;
          envelope_hash?: string;
          failure_reason?: string | null;
          http_status?: number | null;
          id?: string;
          method?: string;
          observed_at?: string;
          readable?: boolean;
          robots_allowed?: boolean;
          run_id?: string;
          target?: string;
        };
        Relationships: [
          {
            foreignKeyName: "observations_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "sweep_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      ops_alerts: {
        Row: {
          created_at: string;
          day: string | null;
          delivered: boolean;
          detail: string | null;
          id: string;
          kind: string;
          stripe_event_id: string | null;
          value: number | null;
        };
        Insert: {
          created_at?: string;
          day?: string | null;
          delivered?: boolean;
          detail?: string | null;
          id?: string;
          kind: string;
          stripe_event_id?: string | null;
          value?: number | null;
        };
        Update: {
          created_at?: string;
          day?: string | null;
          delivered?: boolean;
          detail?: string | null;
          id?: string;
          kind?: string;
          stripe_event_id?: string | null;
          value?: number | null;
        };
        Relationships: [];
      };
      ops_daily: {
        Row: {
          active_accounts: number;
          avg_latency_ms: number | null;
          computed_at: string;
          day: string;
          error_calls: number;
          total_calls: number;
          total_cost_usd: number | null;
          trust_rate: number | null;
          trusted_reads: number;
        };
        Insert: {
          active_accounts?: number;
          avg_latency_ms?: number | null;
          computed_at?: string;
          day: string;
          error_calls?: number;
          total_calls?: number;
          total_cost_usd?: number | null;
          trust_rate?: number | null;
          trusted_reads?: number;
        };
        Update: {
          active_accounts?: number;
          avg_latency_ms?: number | null;
          computed_at?: string;
          day?: string;
          error_calls?: number;
          total_calls?: number;
          total_cost_usd?: number | null;
          trust_rate?: number | null;
          trusted_reads?: number;
        };
        Relationships: [];
      };
      outcome_reports: {
        Row: {
          created_at: string;
          id: string;
          legibility_id: string | null;
          note: string | null;
          observed_currency: string | null;
          observed_price: number | null;
          outcome: string;
          request_id: string | null;
          usage_id: number | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          legibility_id?: string | null;
          note?: string | null;
          observed_currency?: string | null;
          observed_price?: number | null;
          outcome: string;
          request_id?: string | null;
          usage_id?: number | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          legibility_id?: string | null;
          note?: string | null;
          observed_currency?: string | null;
          observed_price?: number | null;
          outcome?: string;
          request_id?: string | null;
          usage_id?: number | null;
          user_id?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          active: boolean;
          burst_per_sec: number;
          created_at: string;
          features: Json;
          id: string;
          included_calls: number;
          name: string;
          overage_cents_per_call: number;
          price_cents: number;
          rate_per_sec: number;
          sort_order: number;
          stripe_price_id: string | null;
          tagline: string | null;
        };
        Insert: {
          active?: boolean;
          burst_per_sec?: number;
          created_at?: string;
          features?: Json;
          id: string;
          included_calls?: number;
          name: string;
          overage_cents_per_call?: number;
          price_cents?: number;
          rate_per_sec?: number;
          sort_order?: number;
          stripe_price_id?: string | null;
          tagline?: string | null;
        };
        Update: {
          active?: boolean;
          burst_per_sec?: number;
          created_at?: string;
          features?: Json;
          id?: string;
          included_calls?: number;
          name?: string;
          overage_cents_per_call?: number;
          price_cents?: number;
          rate_per_sec?: number;
          sort_order?: number;
          stripe_price_id?: string | null;
          tagline?: string | null;
        };
        Relationships: [];
      };
      product_cache: {
        Row: {
          cache_key: string;
          calibration_version: string | null;
          confidence: number;
          created_by: string | null;
          expires_at: string;
          fetched_at: string;
          field_confidence: Json;
          gtin: string | null;
          id: string;
          legibility_id: string | null;
          method: string;
          product: Json;
          takedown: boolean;
          url: string | null;
        };
        Insert: {
          cache_key: string;
          calibration_version?: string | null;
          confidence: number;
          created_by?: string | null;
          expires_at: string;
          fetched_at?: string;
          field_confidence?: Json;
          gtin?: string | null;
          id?: string;
          legibility_id?: string | null;
          method: string;
          product: Json;
          takedown?: boolean;
          url?: string | null;
        };
        Update: {
          cache_key?: string;
          calibration_version?: string | null;
          confidence?: number;
          created_by?: string | null;
          expires_at?: string;
          fetched_at?: string;
          field_confidence?: Json;
          gtin?: string | null;
          id?: string;
          legibility_id?: string | null;
          method?: string;
          product?: Json;
          takedown?: boolean;
          url?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          approved: boolean;
          approved_at: string | null;
          company: string | null;
          created_at: string;
          display_name: string | null;
          email: string | null;
          id: string;
          updated_at: string;
        };
        Insert: {
          approved?: boolean;
          approved_at?: string | null;
          company?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          id: string;
          updated_at?: string;
        };
        Update: {
          approved?: boolean;
          approved_at?: string | null;
          company?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      resolutions: {
        Row: {
          completed_at: string | null;
          confidence: number | null;
          cost_usd: number | null;
          created_at: string;
          error: string | null;
          id: string;
          input: Json;
          result: Json | null;
          status: string;
          user_id: string;
        };
        Insert: {
          completed_at?: string | null;
          confidence?: number | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          input: Json;
          result?: Json | null;
          status?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          confidence?: number | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          input?: Json;
          result?: Json | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean;
          created_at: string;
          current_period_end: string | null;
          current_period_start: string | null;
          id: string;
          plan_id: string;
          status: string;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          id?: string;
          plan_id: string;
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cancel_at_period_end?: boolean;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          id?: string;
          plan_id?: string;
          status?: string;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      sweep_runs: {
        Row: {
          attempted: number;
          blocked: number;
          cohorts: string[];
          cost_cap_usd: number;
          cost_usd: number;
          failed: number;
          finished_at: string | null;
          id: string;
          inserted: number;
          item_cap: number;
          notes: string | null;
          started_at: string;
          status: string;
          succeeded: number;
        };
        Insert: {
          attempted?: number;
          blocked?: number;
          cohorts: string[];
          cost_cap_usd: number;
          cost_usd?: number;
          failed?: number;
          finished_at?: string | null;
          id?: string;
          inserted?: number;
          item_cap: number;
          notes?: string | null;
          started_at?: string;
          status?: string;
          succeeded?: number;
        };
        Update: {
          attempted?: number;
          blocked?: number;
          cohorts?: string[];
          cost_cap_usd?: number;
          cost_usd?: number;
          failed?: number;
          finished_at?: string | null;
          id?: string;
          inserted?: number;
          item_cap?: number;
          notes?: string | null;
          started_at?: string;
          status?: string;
          succeeded?: number;
        };
        Relationships: [];
      };
      takedown_requests: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          notes: string | null;
          reason: string;
          resolved_at: string | null;
          status: string;
          url: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          notes?: string | null;
          reason: string;
          resolved_at?: string | null;
          status?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          notes?: string | null;
          reason?: string;
          resolved_at?: string | null;
          status?: string;
          url?: string;
        };
        Relationships: [];
      };
      trial_grants: {
        Row: {
          account_id: string;
          allowance: number;
          cost_fuse_cents: number;
          ended_at: string | null;
          ends_at: string;
          granted_by: string | null;
          invitation_id: string | null;
          starts_at: string;
        };
        Insert: {
          account_id: string;
          allowance: number;
          cost_fuse_cents: number;
          ended_at?: string | null;
          ends_at: string;
          granted_by?: string | null;
          invitation_id?: string | null;
          starts_at?: string;
        };
        Update: {
          account_id?: string;
          allowance?: number;
          cost_fuse_cents?: number;
          ended_at?: string | null;
          ends_at?: string;
          granted_by?: string | null;
          invitation_id?: string | null;
          starts_at?: string;
        };
        Relationships: [];
      };
      read_reservations: {
        Row: {
          delivery_id: string;
          user_id: string;
          api_key_id: string;
          input_hash: string | null;
          retry_hash: string | null;
          potential_cents: number;
          expires_at: string;
        };
        Insert: {
          delivery_id: string;
          user_id: string;
          api_key_id: string;
          input_hash?: string | null;
          retry_hash?: string | null;
          potential_cents: number;
          expires_at: string;
        };
        Update: {
          delivery_id?: string;
          user_id?: string;
          api_key_id?: string;
          input_hash?: string | null;
          retry_hash?: string | null;
          potential_cents?: number;
          expires_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "read_reservations_api_key_id_fkey";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      usage_events: {
        Row: {
          api_key_id: string | null;
          billable: boolean;
          cached: boolean;
          calibration_version: string | null;
          confidence: number | null;
          cost_usd: number;
          created_at: string;
          delivery_id: string | null;
          input_hash: string | null;
          retry_hash: string | null;
          domain: string | null;
          endpoint: string | null;
          envelope_hash: string | null;
          id: number;
          method: string | null;
          latency_ms: number | null;
          meta: Json;
          product_returned: boolean | null;
          request_id: string | null;
          status: number;
          tool: string;
          user_id: string;
        };
        Insert: {
          api_key_id?: string | null;
          billable?: boolean;
          cached?: boolean;
          calibration_version?: string | null;
          confidence?: number | null;
          cost_usd?: number;
          created_at?: string;
          delivery_id?: string | null;
          input_hash?: string | null;
          retry_hash?: string | null;
          domain?: string | null;
          endpoint?: string | null;
          envelope_hash?: string | null;
          id?: number;
          method?: string | null;
          latency_ms?: number | null;
          meta?: Json;
          product_returned?: boolean | null;
          request_id?: string | null;
          status?: number;
          tool: string;
          user_id: string;
        };
        Update: {
          api_key_id?: string | null;
          billable?: boolean;
          cached?: boolean;
          calibration_version?: string | null;
          confidence?: number | null;
          cost_usd?: number;
          created_at?: string;
          delivery_id?: string | null;
          input_hash?: string | null;
          retry_hash?: string | null;
          domain?: string | null;
          endpoint?: string | null;
          envelope_hash?: string | null;
          id?: number;
          method?: string | null;
          latency_ms?: number | null;
          meta?: Json;
          product_returned?: boolean | null;
          request_id?: string | null;
          status?: number;
          tool?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_events_api_key_id_fkey";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      waitlist: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          check_id: string | null;
          company: string | null;
          created_at: string;
          email: string;
          id: string;
          source: string | null;
          status: string;
          use_case: string | null;
        };
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          check_id?: string | null;
          company?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          source?: string | null;
          status?: string;
          use_case?: string | null;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          check_id?: string | null;
          company?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          source?: string | null;
          status?: string;
          use_case?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "waitlist_check_id_fkey";
            columns: ["check_id"];
            isOneToOne: false;
            referencedRelation: "domain_checks";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_deliveries: {
        Row: {
          attempt: number;
          created_at: string;
          delivered_at: string | null;
          event: string;
          id: string;
          next_retry_at: string | null;
          payload: Json;
          status_code: number | null;
          success: boolean;
          webhook_id: string;
        };
        Insert: {
          attempt?: number;
          created_at?: string;
          delivered_at?: string | null;
          event: string;
          id?: string;
          next_retry_at?: string | null;
          payload?: Json;
          status_code?: number | null;
          success?: boolean;
          webhook_id: string;
        };
        Update: {
          attempt?: number;
          created_at?: string;
          delivered_at?: string | null;
          event?: string;
          id?: string;
          next_retry_at?: string | null;
          payload?: Json;
          status_code?: number | null;
          success?: boolean;
          webhook_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      webhooks: {
        Row: {
          active: boolean;
          created_at: string;
          events: string[];
          id: string;
          last_delivery_at: string | null;
          last_status: number | null;
          secret: string;
          url: string;
          user_id: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          events?: string[];
          id?: string;
          last_delivery_at?: string | null;
          last_status?: number | null;
          secret: string;
          url: string;
          user_id: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          events?: string[];
          id?: string;
          last_delivery_at?: string | null;
          last_status?: number | null;
          secret?: string;
          url?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      x402_pending: {
        Row: {
          id: string;
          payment_id: string;
          started_at: string;
          amount_usd: number;
          network: string;
          tool: string;
          usd_rate: number;
          rate_as_of: string;
        };
        Insert: {
          id: string;
          payment_id: string;
          started_at?: string;
          amount_usd: number;
          network: string;
          tool: string;
          usd_rate: number;
          rate_as_of: string;
        };
        Update: {
          id?: string;
          payment_id?: string;
          started_at?: string;
          amount_usd?: number;
          network?: string;
          tool?: string;
          usd_rate?: number;
          rate_as_of?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      cohort_readability: {
        Row: {
          blocked: number | null;
          cohort: string | null;
          cost_usd: number | null;
          domains: number | null;
          error: number | null;
          first_observed: string | null;
          js_shell: number | null;
          last_observed: string | null;
          low_confidence: number | null;
          no_structured_data: number | null;
          not_a_product: number | null;
          observations: number | null;
          readable: number | null;
          robots_disallowed: number | null;
          run_id: string | null;
          timeout: number | null;
          unreadable: number | null;
          unreadable_pct: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "observations_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "sweep_runs";
            referencedColumns: ["id"];
          },
        ];
      };
      domain_latest: {
        Row: {
          cohort: string | null;
          confidence: number | null;
          domain: string | null;
          failure_reason: string | null;
          http_status: number | null;
          method: string | null;
          observed_at: string | null;
          readable: boolean | null;
          robots_allowed: boolean | null;
          target: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      close_seal_list: {
        Args: { _list: string; _stamp: string; _stamped_at: string };
        Returns: number;
      };
      keep_day: {
        Args: {
          _before: string | null;
          _day: string;
          _row_list: string | null;
          _rows: Json;
          _seal: string;
          _stamp: string | null;
          _stamped_at: string | null;
          _words: Json;
        };
        Returns: string;
      };
      keep_shop_visits: {
        Args: { _rows: Json };
        Returns: number;
      };
      kept_page: {
        Args: { _page: string };
        Returns: {
          day: string;
          line: string;
          n: number;
          sale: string | null;
          sealed: boolean;
          shop: string;
        }[];
      };
      kept_proof: {
        Args: { _after: string | null; _day: string | null; _page: string };
        Returns: {
          day: string;
          line: string;
          n: number;
          row_list: string;
          seal: string;
          shop: string;
          stamp: string;
          stamped_at: string;
          words: Json;
        }[];
      };
      note_sale_check: {
        Args: {
          _caller: string | null;
          _client: string | null;
          _days: number;
          _page: string;
          _route: string;
          _url: string;
        };
        Returns: undefined;
      };
      open_seal_list: { Args: never; Returns: string | null };
      production_readings: {
        Args: { _as_of: string };
        Returns: {
          as_of: string;
          week_of: string;
          previous_week_of: string;
          current_keys: number;
          previous_keys: number;
          weekly_builders: number;
          trusted_reads_30d: number;
          cached_under_0_0005_30d: number;
          internal_roster_sha256: string;
        }[];
      };
      save_domain_check: {
        Args: { _email: string; _check: Json };
        Returns: { capture_id: string; emailed: boolean; created: boolean }[];
      };
      account_acquisition_source: { Args: { _account_id: string }; Returns: string };
      check_kill_floor: { Args: never; Returns: undefined };
      claim_founding_entry: { Args: { _account_id: string; _entry_id: string }; Returns: boolean };
      claim_founding_run: {
        Args: {
          _attempt_id?: string;
          _cost_ceiling_usd: number;
          _domain: string | null;
          _ip_hash: string;
          _per_day: number;
          _per_domain: number;
          _per_ip: number;
        };
        Returns: { allowed: boolean; reason: string; run_id: string | null }[];
      };
      complete_founding_run: {
        Args: { _cost_usd: number; _run_id: string; _status: string };
        Returns: undefined;
      };
      compute_ops_daily: { Args: { _day?: string }; Returns: undefined };
      entitlement_check: {
        Args: { _user_id: string };
        Returns: {
          allowed: boolean;
          cost_spent_cents: number;
          included_calls: number;
          plan_id: string;
          reason: string;
          used_billable: number;
        }[];
      };
      growth_export_counts: {
        Args: { _captured_at: string; _end: string; _start: string };
        Returns: {
          accounts: number;
          events: number;
          reads: number;
          settlements: number;
          settlements_since: string | null;
        }[];
      };
      growth_export_settlements: {
        Args: { _end: string; _start: string };
        Returns: Json;
      };
      growth_export_rows: {
        Args: { _captured_at: string; _end: string; _start: string };
        Returns: Json;
      };
      admin_waitlist_status: {
        Args: {
          _actor: string;
          _id: string;
          _expected: string;
          _expected_check: string | null;
          _expected_approval: string | null;
          _status: string;
        };
        Returns: boolean;
      };
      admin_internal_page: {
        Args: { _actor: string; _page: number };
        Returns: Json;
      };
      admin_internal_account: {
        Args: {
          _actor: string;
          _account_id: string | null;
          _email: string | null;
          _class: string | null;
          _expected_class: string | null;
          _expected_added_at: string | null;
        };
        Returns: boolean;
      };
      admin_internal_key: {
        Args: {
          _actor: string;
          _key_id: string;
          _class: string | null;
          _expected_class: string | null;
        };
        Returns: boolean;
      };
      admin_trial_page: {
        Args: { _actor: string; _page: number };
        Returns: Json;
      };
      admin_grant_trial: {
        Args: {
          _actor: string;
          _account_id: string | null;
          _email: string | null;
          _allowance: number;
          _cost_fuse_cents: number;
          _days: number;
          _invitation_id: string | null;
        };
        Returns: boolean;
      };
      admin_end_trial: { Args: { _actor: string; _account_id: string }; Returns: boolean };
      grant_trial: {
        Args: {
          _account_id: string;
          _allowance: number;
          _cost_fuse_cents: number;
          _days: number;
          _granted_by: string | null;
          _invitation_id: string | null;
        };
        Returns: { ends_at: string; starts_at: string }[];
      };
      end_trial: { Args: { _account_id: string }; Returns: boolean };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_trusted_read: {
        Args: {
          _calibration_version: string;
          _confidence: number;
          _endpoint: string;
          _product_returned: boolean;
        };
        Returns: boolean;
      };
      kill_dashboard: {
        Args: never;
        Returns: {
          red_threshold: string;
          signal: string;
          status: string;
          value: number;
        }[];
      };
      admin_read_totals: {
        Args: { _actor: string };
        Returns: {
          active_accounts: number;
          billable_reads: number;
          external_keys: number;
          iso_week: string;
          trusted_reads: number;
          week_start: string;
        }[];
      };
      northstar_weekly: {
        Args: { _since?: string };
        Returns: {
          total_calls: number;
          trusted_reads: number;
          user_id: string;
          week: string;
        }[];
      };
      northstar_weekly_keys: {
        Args: { _week_start?: string };
        Returns: {
          iso_week: string;
          key_id: string;
          trusted_reads: number;
          week_start: string;
        }[];
      };
      checkout_attempt: {
        Args: {
          _user_id: string;
          _plan: string;
          _amount: number;
          _terms: Json;
          _prior: string | null;
          _session: string | null;
        };
        Returns: Json;
      };
      reconcile_billing: {
        Args: {
          _event_id: string;
          _kind: string;
          _resource_id: string;
          _cursor: number | null;
          _snapshot: Json;
        };
        Returns: Json;
      };
      begin_x402_settlement: {
        Args: {
          _attempt_id: string;
          _payment_id: string;
          _network: string;
          _amount_usd: number;
          _tool: string;
          _usd_rate: number;
          _rate_as_of: string;
        };
        Returns: Json;
      };
      record_x402_settlement: {
        Args: {
          _attempt_id?: string | null;
          _amount_usd: number;
          _failure_reason: string | null;
          _network: string;
          _payment_id: string;
          _rate_as_of: string;
          _status: string;
          _tool: string | null;
          _usd_rate: number;
        };
        Returns: string | null;
      };
      record_founding_view: { Args: { _ip_hash: string; _source: string }; Returns: boolean };
      record_email_verified: {
        Args: { _account_id: string };
        Returns: { first: boolean; invitation_id: string | null; source: string }[];
      };
      record_key_client: { Args: { _client: string; _key_id: string }; Returns: boolean };
      record_key_creation: { Args: { _key_id: string; _touch: Json }; Returns: undefined };
      record_read_outcome: {
        Args: {
          _user_id: string;
          _key_id: string;
          _request_id: string | null;
          _legibility_id: string | null;
          _outcome: string;
          _observed_price: number | null;
          _observed_currency: string | null;
          _note: string | null;
        };
        Returns: string;
      };
      shop_visit: {
        Args: { _shop: string };
        Returns: { hidden: boolean; visit: Json | null }[];
      };
      shop_visits_latest: {
        Args: never;
        Returns: { visit: Json }[];
      };
      verify_product_source: {
        Args: { _cache_key: string; _snapshot: Json | null };
        Returns: Json;
      };
      verify_product_cache: {
        Args: { _cache_key: string; _snapshot: Json | null };
        Returns: Json;
      };
      reserve_product_read: {
        Args: {
          _user_id: string;
          _key_id: string;
          _delivery_id: string | null;
          _retry_hash: string | null;
          _input_hash: string | null;
          _fanout: number;
        };
        Returns: Json;
      };
      rate_check: {
        Args: { _user_id: string };
        Returns: {
          allowed: boolean;
          lim: number;
          reset_seconds: number;
          used: number;
        }[];
      };
      read_interface: { Args: { _endpoint: string }; Returns: string };
      trial_cost_per_call: {
        Args: never;
        Returns: {
          avg_usd: number | null;
          calls: number;
          max_usd: number | null;
          p95_usd: number | null;
        }[];
      };
      trust_rate_by_method: {
        Args: { _since?: string };
        Returns: {
          calls: number;
          gate_pass: number;
          gate_pass_rate: number;
          method: string;
        }[];
      };
      usage_current_period: {
        Args: { _user_id?: string };
        Returns: {
          cached_calls: number;
          calls: number;
          cost_usd: number;
          live_calls: number;
        }[];
      };
    };
    Enums: {
      app_role: "admin" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const;
