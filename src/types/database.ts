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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      music_schedules: {
        Row: { month_start: string; services: Json; version: number; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      chord_sheets: {
        Row: {
          song_key: string
          object_path: string | null
          drive_file_id: string | null
          file_name: string | null
          file_url: string | null
          mime_type: string | null
          file_modified_at: string | null
          single_file: boolean
          linked_by: 'upload' | 'choice'
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      bulletins: {
        Row: {
          id: string
          service_date: string
          template_id: string
          template_version: number
          document: Json
          source: Json
          version: number
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: { service_date: string; template_id: string; template_version: number; document: Json; source: Json; updated_by?: string | null }
        Update: { document?: Json; source?: Json; version?: number; template_version?: number; updated_by?: string | null }
        Relationships: []
      }
      bulletin_publications: {
        Row: {
          id: string
          destination: string
          service_date: string
          bulletin_type: string
          status: string
          source: string
          mime_type: string
          file_name: string | null
          file_size: number
          page_count: number | null
          content_sha256: string
          liturgy_version: number | null
          liturgy_locked: boolean
          drive_file_id: string
          drive_revision_id: string | null
          drive_modified_at: string | null
          upload_session: string | null
          permission_ids: Json | null
          error: string | null
          published_by: string | null
          started_at: string
          completed_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      kids_ministry_schedule_history: {
        Row: {
          id: string
          kind: string
          status: string
          summary: string
          reason: string | null
          assign_mode: string | null
          op: Json
          changes: Json | null
          snapshot: Json | null
          expected: Json | null
          error: string | null
          undo_of: string | null
          created_by: string | null
          created_at: string
          completed_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      kids_ministry_class_metadata: {
        Row: { lesson: number; completed: boolean; completed_at: string | null; notes: string | null; updated_by: string | null; updated_at: string }
        Insert: { lesson: number; completed?: boolean; completed_at?: string | null; notes?: string | null; updated_by?: string | null; updated_at?: string }
        Update: { completed?: boolean; completed_at?: string | null; notes?: string | null; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      kids_ministry_food: {
        Row: { service_date: string; choice: string; menu_sunday: number | null; food: string | null; drinks: string | null; cost_centavos: number | null; updated_by: string | null; updated_at: string }
        Insert: { service_date: string; choice: string; menu_sunday?: number | null; food?: string | null; drinks?: string | null; cost_centavos?: number | null; updated_by?: string | null; updated_at?: string }
        Update: { choice?: string; menu_sunday?: number | null; food?: string | null; drinks?: string | null; cost_centavos?: number | null; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      kids_ministry_monthly_budgets: {
        Row: { month: string; requested_centavos: number | null; approved_centavos: number | null; received_centavos: number | null; notes: string | null; updated_by: string | null; updated_at: string }
        Insert: { month: string; requested_centavos?: number | null; approved_centavos?: number | null; received_centavos?: number | null; notes?: string | null; updated_by?: string | null; updated_at?: string }
        Update: { requested_centavos?: number | null; approved_centavos?: number | null; received_centavos?: number | null; notes?: string | null; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      kids_ministry_expenses: {
        Row: {
          id: string
          expense_date: string
          description: string
          category: string
          amount_centavos: number
          notes: string | null
          class_date: string | null
          reference: string | null
          created_by: string | null
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: { id?: string; expense_date: string; description: string; category: string; amount_centavos: number; notes?: string | null; class_date?: string | null; reference?: string | null; created_by?: string | null; updated_by?: string | null; updated_at?: string }
        Update: { expense_date?: string; description?: string; category?: string; amount_centavos?: number; notes?: string | null; class_date?: string | null; reference?: string | null; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      planner_profiles: {
        Row: { id: string; display_name: string; avatar_path: string | null; is_active: boolean; display_order: number; created_at: string; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      cpp_song_registrations: {
        Row: { service_date: string; slot: string; title: string; title_key: string; mode: string; status: string; detail: string | null; previous_title: string | null; songlist_row: number | null; attempts: number; claimed_at: string | null; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      song_recordings: {
        Row: { song_key: string; song_title: string; video_id: string; video_title: string | null; channel_title: string | null; updated_by: string | null; updated_at: string }
        Insert: { song_key: string; song_title: string; video_id: string; video_title?: string | null; channel_title?: string | null; updated_by?: string | null; updated_at?: string }
        Update: { song_title?: string; video_id?: string; video_title?: string | null; channel_title?: string | null; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      bulletin_defaults: {
        Row: { key: string; value: Json; updated_by: string | null; updated_at: string }
        Insert: { key: string; value: Json; updated_by?: string | null }
        Update: { value?: Json; updated_by?: string | null }
        Relationships: []
      }
      song_lyrics: {
        Row: {
          id: string
          song_key: string
          title: string
          arrangement: string
          lyrics: string
          attribution: string
          copyright: string
          updated_by: string | null
          updated_at: string
        }
        Insert: { song_key: string; title: string; arrangement?: string; lyrics: string; attribution?: string; copyright?: string; updated_by?: string | null }
        Update: { title?: string; lyrics?: string; attribution?: string; copyright?: string; updated_by?: string | null }
        Relationships: []
      }
      member_unavailability: {
        Row: {
          id: string
          member: string
          start_date: string
          end_date: string
          reason: string | null
          declared_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: { member: string; start_date: string; end_date: string; reason?: string | null; declared_by?: string | null }
        Update: { member?: string; start_date?: string; end_date?: string; reason?: string | null; declared_by?: string | null }
        Relationships: []
      }
      reminders: {
        Row: import('./reminder').Reminder
        Insert: import('./reminder').ReminderFields & {id?:string}
        Update: import('./reminder').ReminderPatch
        Relationships: []
      }
      liturgies: {
        Row: {
          assignments: NonNullable<Json>
          cpp_song_1: string | null
          cpp_song_2: string | null
          created_at: string
          exhortation: string | null
          id: string
          last_synced_at: string | null
          liturgy_text: string
          passages: NonNullable<Json>
          preacher: string | null
          reconciliation: string[]
          service_date: string
          sheet_songs: string[]
          songs: NonNullable<Json>
          sync_ambiguous: string[]
          sync_attempted_at: string | null
          sync_confirmed_songs: string[]
          sync_error: string | null
          sync_not_found: string[]
          sync_status: string
          template_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          assignments?: NonNullable<Json>
          cpp_song_1?: string | null
          cpp_song_2?: string | null
          created_at?: string
          exhortation?: string | null
          id?: string
          last_synced_at?: string | null
          liturgy_text: string
          passages?: NonNullable<Json>
          preacher?: string | null
          reconciliation?: string[]
          service_date: string
          sheet_songs?: string[]
          songs?: NonNullable<Json>
          sync_ambiguous?: string[]
          sync_attempted_at?: string | null
          sync_confirmed_songs?: string[]
          sync_error?: string | null
          sync_not_found?: string[]
          sync_status?: string
          template_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          assignments?: NonNullable<Json>
          cpp_song_1?: string | null
          cpp_song_2?: string | null
          created_at?: string
          exhortation?: string | null
          id?: string
          last_synced_at?: string | null
          liturgy_text?: string
          passages?: NonNullable<Json>
          preacher?: string | null
          reconciliation?: string[]
          service_date?: string
          sheet_songs?: string[]
          songs?: NonNullable<Json>
          sync_ambiguous?: string[]
          sync_attempted_at?: string | null
          sync_confirmed_songs?: string[]
          sync_error?: string | null
          sync_not_found?: string[]
          sync_status?: string
          template_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      liturgy_drafts: {
        Row: {
          created_at: string
          draft_data: NonNullable<Json>
          field_editors: NonNullable<Json>
          field_versions: NonNullable<Json>
          finalized_at: string | null
          finalized_by: string | null
          id: string
          service_date: string
          status: string
          template_id: string
          template_overridden: boolean
          updated_at: string
          updated_by: string | null
          version: number
          draft_state: Json | null
        }
        ComputedFields: "draft_state"
        Insert: {
          created_at?: string
          draft_data?: NonNullable<Json>
          field_editors?: NonNullable<Json>
          field_versions?: NonNullable<Json>
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          service_date: string
          status?: string
          template_id: string
          template_overridden?: boolean
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          draft_data?: NonNullable<Json>
          field_editors?: NonNullable<Json>
          field_versions?: NonNullable<Json>
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          service_date?: string
          status?: string
          template_id?: string
          template_overridden?: boolean
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: []
      }
      service_reviews: {
        Row: {
          attendees: NonNullable<Json>
          attendees_text: string | null
          content: string
          created_at: string
          finalized_at: string | null
          id: string
          meeting_date: string | null
          meeting_time: string | null
          search_text: string | null
          sections: NonNullable<Json>
          service_date: string
          status: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          attendees?: NonNullable<Json>
          attendees_text?: never
          content: string
          created_at?: string
          finalized_at?: string | null
          id?: string
          meeting_date?: string | null
          meeting_time?: string | null
          search_text?: never
          sections?: NonNullable<Json>
          service_date: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          attendees?: NonNullable<Json>
          attendees_text?: never
          content: string
          created_at?: string
          finalized_at?: string | null
          id?: string
          meeting_date?: string | null
          meeting_time?: string | null
          search_text?: never
          sections?: NonNullable<Json>
          service_date?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      volunteer_lov: { Args: Record<PropertyKey, never>; Returns: Json }
      save_music_schedule: {
        Args: { p_month: string; p_services: Json; p_version: number; p_confirm: Json }
        Returns: number
      }
      link_chord_sheet: {
        Args: {
          p_song: string
          p_file: string
          p_name: string
          p_url: string
          p_mime: string
          p_modified: string
          p_single: boolean
          p_linked_by: 'upload' | 'choice'
        }
        Returns: undefined
      }
      draft_guard: { Args: Record<PropertyKey, never>; Returns: undefined }
      draft_state: {
        Args: {
          d: Omit<
            Database["public"]["Tables"]["liturgy_drafts"]["Row"],
            Database["public"]["Tables"]["liturgy_drafts"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      draft_topic: { Args: { p_date: string }; Returns: string }
      finalize_liturgy_draft: {
        Args: { p_date: string; p_editor: string; p_version: number }
        Returns: Json
      }
      is_planning_account: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      open_liturgy_draft: {
        Args: { p_date: string; p_template: string }
        Returns: Json
      }
      reopen_liturgy_draft: {
        Args: { p_date: string; p_editor: string }
        Returns: Json
      }
      replace_liturgy_values: {
        Args: { p_date: string; p_editor: string; p_values: Json }
        Returns: Json
      }
      review_sections_text: {
        Args: { sections: Json }
        Returns: string
      }
      set_liturgy_field: {
        Args: {
          p_base_rev: number
          p_date: string
          p_editor: string
          p_field: string
          p_value: string
        }
        Returns: Json
      }
      set_liturgy_template: {
        Args: {
          p_base_rev: number
          p_date: string
          p_editor: string
          p_overridden: boolean
          p_template: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
