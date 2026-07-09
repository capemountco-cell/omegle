export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      active_matches: {
        Row: {
          ended_at: string | null
          id: string
          session_a: string
          session_b: string
          started_at: string
          status: Database["public"]["Enums"]["match_status"]
        }
        Insert: {
          ended_at?: string | null
          id?: string
          session_a: string
          session_b: string
          started_at?: string
          status?: Database["public"]["Enums"]["match_status"]
        }
        Update: {
          ended_at?: string | null
          id?: string
          session_a?: string
          session_b?: string
          started_at?: string
          status?: Database["public"]["Enums"]["match_status"]
        }
        Relationships: [
          {
            foreignKeyName: "active_matches_session_a_fkey"
            columns: ["session_a"]
            isOneToOne: false
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_matches_session_b_fkey"
            columns: ["session_b"]
            isOneToOne: false
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_ledger: {
        Row: {
          anonymous_id: string
          created_at: string
          delta: number
          id: string
          metadata: Json
          reason: string
          stripe_event_id: string | null
        }
        Insert: {
          anonymous_id: string
          created_at?: string
          delta: number
          id?: string
          metadata?: Json
          reason: string
          stripe_event_id?: string | null
        }
        Update: {
          anonymous_id?: string
          created_at?: string
          delta?: number
          id?: string
          metadata?: Json
          reason?: string
          stripe_event_id?: string | null
        }
        Relationships: []
      }
      guest_sessions: {
        Row: {
          age_range: string | null
          anonymous_id: string
          country: string | null
          created_at: string
          current_match: string | null
          gender: string | null
          id: string
          interests: string[]
          language: string | null
          last_seen: string
          pin: string | null
          preferred_gender: string | null
          session_token: string
          status: Database["public"]["Enums"]["chat_status"]
        }
        Insert: {
          age_range?: string | null
          anonymous_id: string
          country?: string | null
          created_at?: string
          current_match?: string | null
          gender?: string | null
          id?: string
          interests?: string[]
          language?: string | null
          last_seen?: string
          pin?: string | null
          preferred_gender?: string | null
          session_token?: string
          status?: Database["public"]["Enums"]["chat_status"]
        }
        Update: {
          age_range?: string | null
          anonymous_id?: string
          country?: string | null
          created_at?: string
          current_match?: string | null
          gender?: string | null
          id?: string
          interests?: string[]
          language?: string | null
          last_seen?: string
          pin?: string | null
          preferred_gender?: string | null
          session_token?: string
          status?: Database["public"]["Enums"]["chat_status"]
        }
        Relationships: []
      }
      matchmaking_queue: {
        Row: {
          id: string
          joined_at: string
          last_ping: string
          search_preferences: Json
          session_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          last_ping?: string
          search_preferences?: Json
          session_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          last_ping?: string
          search_preferences?: Json
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchmaking_queue_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: string
          confidence: number | null
          created_at: string
          id: string
          report_id: string
          reviewed: boolean
        }
        Insert: {
          action: string
          confidence?: number | null
          created_at?: string
          id?: string
          report_id: string
          reviewed?: boolean
        }
        Update: {
          action?: string
          confidence?: number | null
          created_at?: string
          id?: string
          report_id?: string
          reviewed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_attempt_log: {
        Row: {
          attempted_at: string
          session_id: string
        }
        Insert: {
          attempted_at?: string
          session_id: string
        }
        Update: {
          attempted_at?: string
          session_id?: string
        }
        Relationships: []
      }
      pin_join_requests: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          pin: string
          requester_session: string
          status: string
          target_session: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          pin: string
          requester_session: string
          status?: string
          target_session: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          pin?: string
          requester_session?: string
          status?: string
          target_session?: string
        }
        Relationships: []
      }
      processed_stripe_events: {
        Row: {
          event_id: string
          event_type: string
          processed_at: string
        }
        Insert: {
          event_id: string
          event_type: string
          processed_at?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          processed_at?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          created_at: string
          grok_score: number | null
          id: string
          notes: string | null
          reason: string
          reported: string | null
          reporter: string | null
          session: string | null
        }
        Insert: {
          created_at?: string
          grok_score?: number | null
          id?: string
          notes?: string | null
          reason: string
          reported?: string | null
          reporter?: string | null
          session?: string | null
        }
        Update: {
          created_at?: string
          grok_score?: number | null
          id?: string
          notes?: string | null
          reason?: string
          reported?: string | null
          reporter?: string | null
          session?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_reported_fkey"
            columns: ["reported"]
            isOneToOne: false
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_fkey"
            columns: ["reporter"]
            isOneToOne: false
            referencedRelation: "guest_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_session_fkey"
            columns: ["session"]
            isOneToOne: false
            referencedRelation: "active_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          anonymous_id: string
          balance: number
          created_at: string
          id: string
          updated_at: string
        }
        Insert: {
          anonymous_id: string
          balance?: number
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          anonymous_id?: string
          balance?: number
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _verify_session: {
        Args: { p_session_id: string; p_token: string }
        Returns: undefined
      }
      cancel_join_request: {
        Args: {
          p_request_id: string
          p_session_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      credit_coins_from_stripe: {
        Args: {
          p_amount: number
          p_anonymous_id: string
          p_event_type: string
          p_metadata?: Json
          p_stripe_event_id: string
        }
        Returns: Json
      }
      end_match: {
        Args: {
          p_match_id: string
          p_session_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      ensure_session_pin: {
        Args: { p_session_id: string; p_session_token: string }
        Returns: string
      }
      get_wallet_balance: { Args: { p_anonymous_id: string }; Returns: number }
      join_queue: {
        Args: {
          p_preferences: Json
          p_session_id: string
          p_session_token: string
        }
        Returns: Json
      }
      leave_queue: {
        Args: { p_session_id: string; p_session_token: string }
        Returns: undefined
      }
      mark_connected: {
        Args: {
          p_match_id: string
          p_session_id: string
          p_session_token: string
        }
        Returns: undefined
      }
      mark_offline: {
        Args: { p_session_id: string; p_session_token: string }
        Returns: undefined
      }
      ping_queue: {
        Args: { p_session_id: string; p_session_token: string }
        Returns: undefined
      }
      refund_coins: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_reason: string
          p_session_id: string
          p_session_token: string
        }
        Returns: number
      }
      register_guest: {
        Args: {
          p_age_confirmed: boolean
          p_anonymous_id: string
          p_filters: Json
        }
        Returns: Json
      }
      release_stale_matches: {
        Args: { p_session_id: string; p_session_token: string }
        Returns: undefined
      }
      report_user: {
        Args: {
          p_match_id: string
          p_notes: string
          p_reason: string
          p_reported_session: string
          p_session_id: string
          p_session_token: string
        }
        Returns: string
      }
      request_join_by_pin: {
        Args: { p_pin: string; p_session_id: string; p_session_token: string }
        Returns: Json
      }
      respond_join_request: {
        Args: {
          p_accept: boolean
          p_request_id: string
          p_session_id: string
          p_session_token: string
        }
        Returns: Json
      }
      spend_coins: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_reason: string
          p_session_id: string
          p_session_token: string
        }
        Returns: number
      }
    }
    Enums: {
      chat_status: "online" | "searching" | "matched" | "busy" | "offline"
      match_status: "pending" | "connected" | "ended" | "failed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      chat_status: ["online", "searching", "matched", "busy", "offline"],
      match_status: ["pending", "connected", "ended", "failed"],
    },
  },
} as const
