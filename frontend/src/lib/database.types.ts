
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"detail": NonNullable<Json>,"id": number,"target_id": string,"target_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id": string,"target_kind": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id"?: string,"target_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"custom_groups": {
                  Row: {
                    "created_at": string,"id": string,"position_x": number,"position_y": number,"title": string,"tournament_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"position_x"?: number,"position_y"?: number,"title": string,"tournament_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"position_x"?: number,"position_y"?: number,"title"?: string,"tournament_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "custom_groups_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "custom_groups_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"match_events": {
                  Row: {
                    "annul_reason": string | null,"annulled_at": string | null,"annulled_by": string | null,"clock_ms": number,"created_at": string,"created_by": string | null,"duration_minutes": number | null,"duration_seconds": number | null,"expulsion_minutes": number | null,"id": string,"is_expulsion": boolean,"is_penalty": boolean,"kind": Database["public"]['Enums']["match_event_kind"],"match_id": string,"note": string | null,"offense_code": string | null,"period": number,"player_id": string | null,"team_id": string | null,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "annul_reason"?: string | null,"annulled_at"?: string | null,"annulled_by"?: string | null,"clock_ms": number,"created_at"?: string,"created_by"?: string | null,"duration_minutes"?: number | null,"duration_seconds"?: number | null,"expulsion_minutes"?: number | null,"id"?: string,"is_expulsion"?: boolean,"is_penalty"?: boolean,"kind": Database["public"]['Enums']["match_event_kind"],"match_id": string,"note"?: string | null,"offense_code"?: string | null,"period": number,"player_id"?: string | null,"team_id"?: string | null,"tournament_id": string
                  }
                  Update: {
                    "annul_reason"?: string | null,"annulled_at"?: string | null,"annulled_by"?: string | null,"clock_ms"?: number,"created_at"?: string,"created_by"?: string | null,"duration_minutes"?: number | null,"duration_seconds"?: number | null,"expulsion_minutes"?: number | null,"id"?: string,"is_expulsion"?: boolean,"is_penalty"?: boolean,"kind"?: Database["public"]['Enums']["match_event_kind"],"match_id"?: string,"note"?: string | null,"offense_code"?: string | null,"period"?: number,"player_id"?: string | null,"team_id"?: string | null,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_events_annulled_by_fkey"
      columns: ["annulled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "match_overview"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "match_events_offense_code_fkey"
      columns: ["offense_code"]
isOneToOne: false
      referencedRelation: "offenses"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "match_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "match_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_tournament_stats"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "match_events_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "match_events_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "match_events_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "away_label": string | null,"away_score": number | null,"away_source_group_id": string | null,"away_source_group_position": number | null,"away_source_match_id": string | null,"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],"away_team_id": string | null,"clock_state": Database["public"]['Enums']["match_clock_state"],"court_id": string | null,"created_at": string,"custom_group_id": string | null,"custom_number": number | null,"elapsed_ms": number,"finished_at": string | null,"group_name": string | null,"home_label": string | null,"home_score": number | null,"home_source_group_id": string | null,"home_source_group_position": number | null,"home_source_match_id": string | null,"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],"home_team_id": string | null,"id": string,"intermission_ends_at": string | null,"intermission_started_at": string | null,"period": number,"period_started_ms": number,"phase": Database["public"]['Enums']["match_phase"],"position_x": number,"position_y": number,"referee_timeout_started_at": string | null,"round": number,"running_since": string | null,"scheduled_at": string | null,"slot": number,"started_at": string | null,"timeout_ends_at": string | null,"timeout_team_id": string | null,"title": string | null,"tournament_id": string,"updated_at": string,"white_side": Database["public"]['Enums']["match_side"]
                  }
                  ComputedFields: never
                  Insert: {
                    "away_label"?: string | null,"away_score"?: number | null,"away_source_group_id"?: string | null,"away_source_group_position"?: number | null,"away_source_match_id"?: string | null,"away_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"away_team_id"?: string | null,"clock_state"?: Database["public"]['Enums']["match_clock_state"],"court_id"?: string | null,"created_at"?: string,"custom_group_id"?: string | null,"custom_number"?: number | null,"elapsed_ms"?: number,"finished_at"?: string | null,"group_name"?: string | null,"home_label"?: string | null,"home_score"?: number | null,"home_source_group_id"?: string | null,"home_source_group_position"?: number | null,"home_source_match_id"?: string | null,"home_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"home_team_id"?: string | null,"id"?: string,"intermission_ends_at"?: string | null,"intermission_started_at"?: string | null,"period"?: number,"period_started_ms"?: number,"phase": Database["public"]['Enums']["match_phase"],"position_x"?: number,"position_y"?: number,"referee_timeout_started_at"?: string | null,"round": number,"running_since"?: string | null,"scheduled_at"?: string | null,"slot": number,"started_at"?: string | null,"timeout_ends_at"?: string | null,"timeout_team_id"?: string | null,"title"?: string | null,"tournament_id": string,"updated_at"?: string,"white_side"?: Database["public"]['Enums']["match_side"]
                  }
                  Update: {
                    "away_label"?: string | null,"away_score"?: number | null,"away_source_group_id"?: string | null,"away_source_group_position"?: number | null,"away_source_match_id"?: string | null,"away_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"away_team_id"?: string | null,"clock_state"?: Database["public"]['Enums']["match_clock_state"],"court_id"?: string | null,"created_at"?: string,"custom_group_id"?: string | null,"custom_number"?: number | null,"elapsed_ms"?: number,"finished_at"?: string | null,"group_name"?: string | null,"home_label"?: string | null,"home_score"?: number | null,"home_source_group_id"?: string | null,"home_source_group_position"?: number | null,"home_source_match_id"?: string | null,"home_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"home_team_id"?: string | null,"id"?: string,"intermission_ends_at"?: string | null,"intermission_started_at"?: string | null,"period"?: number,"period_started_ms"?: number,"phase"?: Database["public"]['Enums']["match_phase"],"position_x"?: number,"position_y"?: number,"referee_timeout_started_at"?: string | null,"round"?: number,"running_since"?: string | null,"scheduled_at"?: string | null,"slot"?: number,"started_at"?: string | null,"timeout_ends_at"?: string | null,"timeout_team_id"?: string | null,"title"?: string | null,"tournament_id"?: string,"updated_at"?: string,"white_side"?: Database["public"]['Enums']["match_side"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_away_source_group_id_fkey"
      columns: ["away_source_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "match_overview"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_court_id_fkey"
      columns: ["court_id"]
isOneToOne: false
      referencedRelation: "tournament_courts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_custom_group_id_fkey"
      columns: ["custom_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_group_id_fkey"
      columns: ["home_source_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "match_overview"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_timeout_team_id_fkey"
      columns: ["timeout_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_timeout_team_id_fkey"
      columns: ["timeout_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_timeout_team_id_fkey"
      columns: ["timeout_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_timeout_team_id_fkey"
      columns: ["timeout_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"offenses": {
                  Row: {
                    "code": string,"label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"label": string,"sort_order": number
                  }
                  Update: {
                    "code"?: string,"label"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"platform_admins": {
                  Row: {
                    "granted_at": string,"granted_by": string | null,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"profile_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "platform_admins_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_identity": {
                  Row: {
                    "created_at": string,"document_id": string,"email": string,"player_id": string,"tournament_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_id": string,"email": string,"player_id": string,"tournament_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"document_id"?: string,"email"?: string,"player_id"?: string,"tournament_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_identity_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_match_history"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_identity_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "player_tournament_stats"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_identity_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_identity_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_identity_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"player_invites": {
                  Row: {
                    "answered_at": string | null,"created_at": string,"id": string,"invited_by": string | null,"player_id": string,"profile_id": string,"status": Database["public"]['Enums']["invite_response"],"team_id": string | null,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string | null,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"player_id": string,"profile_id": string,"status"?: Database["public"]['Enums']["invite_response"],"team_id"?: string | null,"tournament_id": string
                  }
                  Update: {
                    "answered_at"?: string | null,"created_at"?: string,"id"?: string,"invited_by"?: string | null,"player_id"?: string,"profile_id"?: string,"status"?: Database["public"]['Enums']["invite_response"],"team_id"?: string | null,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_invites_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "player_tournament_stats"
      referencedColumns: ["player_id"]
    },{
      foreignKeyName: "player_invites_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "player_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "player_invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_invites_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"players": {
                  Row: {
                    "banner_path": string | null,"cap_number": number | null,"category": string | null,"created_at": string,"first_name": string,"id": string,"is_captain": boolean,"is_participant": boolean,"is_vice_captain": boolean,"last_name": string | null,"nickname": string | null,"photo_path": string | null,"status": Database["public"]['Enums']["player_status"],"team_id": string | null,"tournament_id": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "banner_path"?: string | null,"cap_number"?: number | null,"category"?: string | null,"created_at"?: string,"first_name": string,"id"?: string,"is_captain"?: boolean,"is_participant"?: boolean,"is_vice_captain"?: boolean,"last_name"?: string | null,"nickname"?: string | null,"photo_path"?: string | null,"status"?: Database["public"]['Enums']["player_status"],"team_id"?: string | null,"tournament_id": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "banner_path"?: string | null,"cap_number"?: number | null,"category"?: string | null,"created_at"?: string,"first_name"?: string,"id"?: string,"is_captain"?: boolean,"is_participant"?: boolean,"is_vice_captain"?: boolean,"last_name"?: string | null,"nickname"?: string | null,"photo_path"?: string | null,"status"?: Database["public"]['Enums']["player_status"],"team_id"?: string | null,"tournament_id"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"banner_path": string | null,"category": string | null,"created_at": string,"display_name": string,"id": string,"locale": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"banner_path"?: string | null,"category"?: string | null,"created_at"?: string,"display_name": string,"id": string,"locale"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"banner_path"?: string | null,"category"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"locale"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"teams": {
                  Row: {
                    "banner_path": string | null,"created_at": string,"created_by": string | null,"delegate_id": string | null,"id": string,"name": string,"photo_path": string | null,"tournament_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "banner_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"delegate_id"?: string | null,"id"?: string,"name": string,"photo_path"?: string | null,"tournament_id": string,"updated_at"?: string
                  }
                  Update: {
                    "banner_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"delegate_id"?: string | null,"id"?: string,"name"?: string,"photo_path"?: string | null,"tournament_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teams_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_delegate_id_fkey"
      columns: ["delegate_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_courts": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"position": number,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"position"?: number,"tournament_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"position"?: number,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_courts_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_courts_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_days": {
                  Row: {
                    "created_at": string,"day": string,"ends_at": string,"id": string,"starts_at": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"ends_at": string,"id"?: string,"starts_at": string,"tournament_id": string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"ends_at"?: string,"id"?: string,"starts_at"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_days_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_days_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_invites": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_on": string | null,"id": string,"kind": Database["public"]['Enums']["invite_kind"],"revoked_at": string | null,"role": Database["public"]['Enums']["staff_role"] | null,"token": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["invite_kind"],"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["staff_role"] | null,"token": string,"tournament_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["invite_kind"],"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["staff_role"] | null,"token"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_invites_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_invites_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_staff": {
                  Row: {
                    "created_at": string,"profile_id": string,"role": Database["public"]['Enums']["staff_role"],"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"profile_id": string,"role": Database["public"]['Enums']["staff_role"],"tournament_id": string
                  }
                  Update: {
                    "created_at"?: string,"profile_id"?: string,"role"?: Database["public"]['Enums']["staff_role"],"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_staff_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_staff_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_staff_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournaments": {
                  Row: {
                    "banner_path": string | null,"category": Database["public"]['Enums']["tournament_category"],"created_at": string,"ends_on": string | null,"format": Database["public"]['Enums']["tournament_format"],"id": string,"intermission_minutes": number,"is_public": boolean,"lineup_max": number,"name": string,"owner_id": string,"period_minutes": number,"points_draw": number,"points_loss": number,"points_win": number,"published_at": string | null,"registration_closes_on": string | null,"registration_open": boolean,"self_registration": boolean,"slot_buffer_minutes": number,"slug": string,"squad_max": number,"standings_order": (string)[],"starts_on": string | null,"status": Database["public"]['Enums']["tournament_status"],"team_mode": Database["public"]['Enums']["team_mode"],"time_zone": string,"timeout_seconds": number,"timeouts_per_period": number,"updated_at": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "banner_path"?: string | null,"category": Database["public"]['Enums']["tournament_category"],"created_at"?: string,"ends_on"?: string | null,"format": Database["public"]['Enums']["tournament_format"],"id"?: string,"intermission_minutes"?: number,"is_public"?: boolean,"lineup_max"?: number,"name": string,"owner_id": string,"period_minutes"?: number,"points_draw"?: number,"points_loss"?: number,"points_win"?: number,"published_at"?: string | null,"registration_closes_on"?: string | null,"registration_open"?: boolean,"self_registration"?: boolean,"slot_buffer_minutes"?: number,"slug": string,"squad_max"?: number,"standings_order"?: (string)[],"starts_on"?: string | null,"status"?: Database["public"]['Enums']["tournament_status"],"team_mode"?: Database["public"]['Enums']["team_mode"],"time_zone"?: string,"timeout_seconds"?: number,"timeouts_per_period"?: number,"updated_at"?: string,"venue"?: string | null
                  }
                  Update: {
                    "banner_path"?: string | null,"category"?: Database["public"]['Enums']["tournament_category"],"created_at"?: string,"ends_on"?: string | null,"format"?: Database["public"]['Enums']["tournament_format"],"id"?: string,"intermission_minutes"?: number,"is_public"?: boolean,"lineup_max"?: number,"name"?: string,"owner_id"?: string,"period_minutes"?: number,"points_draw"?: number,"points_loss"?: number,"points_win"?: number,"published_at"?: string | null,"registration_closes_on"?: string | null,"registration_open"?: boolean,"self_registration"?: boolean,"slot_buffer_minutes"?: number,"slug"?: string,"squad_max"?: number,"standings_order"?: (string)[],"starts_on"?: string | null,"status"?: Database["public"]['Enums']["tournament_status"],"team_mode"?: Database["public"]['Enums']["team_mode"],"time_zone"?: string,"timeout_seconds"?: number,"timeouts_per_period"?: number,"updated_at"?: string,"venue"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournaments_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "match_overview": {
                  Row: {
                    "away_label": string | null,"away_score": number | null,"away_source_group_id": string | null,"away_source_group_position": number | null,"away_source_group_title": string | null,"away_source_match_id": string | null,"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],"away_team_id": string | null,"clock_state": Database["public"]['Enums']["match_clock_state"] | null,"court_id": string | null,"court_name": string | null,"custom_group_id": string | null,"custom_group_title": string | null,"custom_number": number | null,"elapsed_ms": number | null,"finished_at": string | null,"group_name": string | null,"home_label": string | null,"home_score": number | null,"home_source_group_id": string | null,"home_source_group_position": number | null,"home_source_group_title": string | null,"home_source_match_id": string | null,"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],"home_team_id": string | null,"id": string,"late_at": string | null,"period": number | null,"phase": Database["public"]['Enums']["match_phase"],"round": number,"scheduled_at": string | null,"scheduled_at_utc": string | null,"slot": number,"started_at": string | null,"starts_soon_at": string | null,"title": string | null,"tournament_id": string,"tournament_time_zone": string,"white_side": Database["public"]['Enums']["match_side"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_away_source_group_id_fkey"
      columns: ["away_source_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "match_overview"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_source_match_id_fkey"
      columns: ["away_source_match_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_court_id_fkey"
      columns: ["court_id"]
isOneToOne: false
      referencedRelation: "tournament_courts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_custom_group_id_fkey"
      columns: ["custom_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_group_id_fkey"
      columns: ["home_source_group_id"]
isOneToOne: false
      referencedRelation: "custom_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "match_overview"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_source_match_id_fkey"
      columns: ["home_source_match_id"]
isOneToOne: false
      referencedRelation: "player_match_history"
      referencedColumns: ["match_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"my_teams": {
                  Row: {
                    "banner_path": string | null,"id": string,"my_role": string | null,"name": string,"photo_path": string | null,"tournament_id": string,"tournament_name": string,"tournament_slug": string,"tournament_status": Database["public"]['Enums']["tournament_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"my_tournaments": {
                  Row: {
                    "banner_path": string | null,"category": Database["public"]['Enums']["tournament_category"],"created_at": string,"ends_on": string | null,"format": Database["public"]['Enums']["tournament_format"],"id": string,"intermission_minutes": number,"is_public": boolean,"lineup_max": number,"my_role": string | null,"name": string,"owner_id": string,"period_minutes": number,"points_draw": number,"points_loss": number,"points_win": number,"published_at": string | null,"registration_closes_on": string | null,"registration_open": boolean,"self_registration": boolean,"slot_buffer_minutes": number,"slug": string,"squad_max": number,"standings_order": (string)[],"starts_on": string | null,"status": Database["public"]['Enums']["tournament_status"],"team_mode": Database["public"]['Enums']["team_mode"],"time_zone": string,"timeout_seconds": number,"timeouts_per_period": number,"updated_at": string,"venue": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "banner_path"?: string | null,"category"?: Database["public"]['Enums']["tournament_category"] | null,"created_at"?: string | null,"ends_on"?: string | null,"format"?: Database["public"]['Enums']["tournament_format"] | null,"id"?: string | null,"intermission_minutes"?: number | null,"is_public"?: boolean | null,"lineup_max"?: number | null,"my_role"?: never,"name"?: string | null,"owner_id"?: string | null,"period_minutes"?: number | null,"points_draw"?: number | null,"points_loss"?: number | null,"points_win"?: number | null,"published_at"?: string | null,"registration_closes_on"?: string | null,"registration_open"?: boolean | null,"self_registration"?: boolean | null,"slot_buffer_minutes"?: number | null,"slug"?: string | null,"squad_max"?: number | null,"standings_order"?: (string)[] | null,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["tournament_status"] | null,"team_mode"?: Database["public"]['Enums']["team_mode"] | null,"time_zone"?: string | null,"timeout_seconds"?: number | null,"timeouts_per_period"?: number | null,"updated_at"?: string | null,"venue"?: string | null
                         }
                        Update: {
                           "banner_path"?: string | null,"category"?: Database["public"]['Enums']["tournament_category"] | null,"created_at"?: string | null,"ends_on"?: string | null,"format"?: Database["public"]['Enums']["tournament_format"] | null,"id"?: string | null,"intermission_minutes"?: number | null,"is_public"?: boolean | null,"lineup_max"?: number | null,"my_role"?: never,"name"?: string | null,"owner_id"?: string | null,"period_minutes"?: number | null,"points_draw"?: number | null,"points_loss"?: number | null,"points_win"?: number | null,"published_at"?: string | null,"registration_closes_on"?: string | null,"registration_open"?: boolean | null,"self_registration"?: boolean | null,"slot_buffer_minutes"?: number | null,"slug"?: string | null,"squad_max"?: number | null,"standings_order"?: (string)[] | null,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["tournament_status"] | null,"team_mode"?: Database["public"]['Enums']["team_mode"] | null,"time_zone"?: string | null,"timeout_seconds"?: number | null,"timeouts_per_period"?: number | null,"updated_at"?: string | null,"venue"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "tournaments_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"player_match_history": {
                  Row: {
                    "away_label": string | null,"away_score": number | null,"away_team_id": string | null,"clock_state": Database["public"]['Enums']["match_clock_state"] | null,"expulsions": number | null,"fouls": number | null,"goals": number | null,"home_label": string | null,"home_score": number | null,"home_team_id": string | null,"is_home": boolean | null,"match_id": string,"phase": Database["public"]['Enums']["match_phase"],"player_id": string,"round": number,"scheduled_at": string | null,"slot": number,"tournament_id": string,"white_side": Database["public"]['Enums']["match_side"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"player_tournament_stats": {
                  Row: {
                    "expulsion_seconds": number | null,"expulsions": number | null,"fouls": number | null,"goals": number | null,"penalty_goals": number | null,"player_id": string,"team_id": string | null,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "expulsion_seconds"?: never,"expulsions"?: never,"fouls"?: never,"goals"?: never,"penalty_goals"?: never,"player_id"?: string | null,"team_id"?: string | null,"tournament_id"?: string | null
                         }
                        Update: {
                           "expulsion_seconds"?: never,"expulsions"?: never,"fouls"?: never,"goals"?: never,"penalty_goals"?: never,"player_id"?: string | null,"team_id"?: string | null,"tournament_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "my_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "standings"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "team_tournament_stats"
      referencedColumns: ["team_id"]
    },{
      foreignKeyName: "players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"standings": {
                  Row: {
                    "drawn": number | null,"goal_difference": number | null,"goals_against": number | null,"goals_for": number | null,"group_name": string | null,"lost": number | null,"played": number | null,"points": number | null,"team_id": string,"tournament_id": string,"won": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"team_tournament_stats": {
                  Row: {
                    "fouls": number | null,"goals_against": number | null,"goals_for": number | null,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "fouls"?: never,"goals_against"?: never,"goals_for"?: never,"team_id"?: string | null,"tournament_id"?: string | null
                         }
                        Update: {
                           "fouls"?: never,"goals_against"?: never,"goals_for"?: never,"team_id"?: string | null,"tournament_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "my_tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "annul_match_event":
{ Args: { "p_event_id": string,"p_reason": string }; Returns: {
              "annul_reason": string | null,
"annulled_at": string | null,
"annulled_by": string | null,
"clock_ms": number,
"created_at": string,
"created_by": string | null,
"duration_minutes": number | null,
"duration_seconds": number | null,
"expulsion_minutes": number | null,
"id": string,
"is_expulsion": boolean,
"is_penalty": boolean,
"kind": Database["public"]['Enums']["match_event_kind"],
"match_id": string,
"note": string | null,
"offense_code": string | null,
"period": number,
"player_id": string | null,
"team_id": string | null,
"tournament_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "match_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_custom_group":
{ Args: { "p_position_x"?: number,"p_position_y"?: number,"p_title": string,"p_tournament_id": string }; Returns: string
                           },
"create_custom_match":
{ Args: { "p_away_source_group_id"?: string,"p_away_source_group_position"?: number,"p_away_source_match_id"?: string,"p_away_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"p_away_team_id"?: string,"p_court_id"?: string,"p_custom_group_id"?: string,"p_home_source_group_id"?: string,"p_home_source_group_position"?: number,"p_home_source_match_id"?: string,"p_home_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"p_home_team_id"?: string,"p_round": number,"p_scheduled_at"?: string,"p_title"?: string,"p_tournament_id": string,"p_white_side"?: Database["public"]['Enums']["match_side"] }; Returns: string
                           },
"create_invite":
{ Args: { "p_expires_on"?: string,"p_kind": Database["public"]['Enums']["invite_kind"],"p_role"?: Database["public"]['Enums']["staff_role"],"p_tournament_id": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"expires_on": string | null,
"id": string,
"kind": Database["public"]['Enums']["invite_kind"],
"revoked_at": string | null,
"role": Database["public"]['Enums']["staff_role"] | null,
"token": string,
"tournament_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "tournament_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_player":
{ Args: { "p_cap_number": number,"p_category": string,"p_first_name": string,"p_is_captain"?: boolean,"p_is_vice_captain"?: boolean,"p_last_name": string,"p_team_id": string,"p_tournament_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_team":
{ Args: { "p_delegate_id"?: string,"p_name": string,"p_tournament_id": string }; Returns: {
              "banner_path": string | null,
"created_at": string,
"created_by": string | null,
"delegate_id": string | null,
"id": string,
"name": string,
"photo_path": string | null,
"tournament_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_tournament":
{ Args: { "p_category": Database["public"]['Enums']["tournament_category"],"p_ends_on"?: string,"p_format": Database["public"]['Enums']["tournament_format"],"p_name": string,"p_starts_on"?: string,"p_time_zone"?: string,"p_venue"?: string }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_custom_group":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"delete_custom_match":
{ Args: { "p_match_id": string }; Returns: undefined
                           },
"delete_platform_account":
{ Args: { "target_profile_id": string }; Returns: undefined
                           },
"delete_player":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"delete_team":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"delete_tournament":
{ Args: { "target_tournament_id": string }; Returns: undefined
                           },
"end_referee_timeout":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"finish_match":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"generate_fixture":
{ Args: { "p_replace"?: boolean,"p_tournament_id": string }; Returns: number
                           },
"grant_platform_admin":
{ Args: { "target_profile_id": string }; Returns: undefined
                           },
"invite_player_by_email":
{ Args: { "p_email": string,"p_player_id": string }; Returns: {
              "answered_at": string | null,
"created_at": string,
"id": string,
"invited_by": string | null,
"player_id": string,
"profile_id": string,
"status": Database["public"]['Enums']["invite_response"],
"team_id": string | null,
"tournament_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "player_invites"
        isOneToOne: true
        isSetofReturn: false
      } },
"join_staff_with_token":
{ Args: { "p_token": string }; Returns: string
                           },
"list_platform_accounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"display_name": string,"email": string,"email_confirmed_at": string,"id": string,"is_platform_admin": boolean,"tournaments_owned": number
            }[]
                           },
"match_clock":
{ Args: { "p_match_id": string }; Returns: {
              "away_score": number,"capacity_ms": number,"clock_state": Database["public"]['Enums']["match_clock_state"],"elapsed_ms": number,"home_score": number,"intermission_ends_at": string,"period": number,"period_minutes": number,"period_ms": number,"referee_timeout_started_at": string,"started_at": string,"timeout_ends_at": string,"timeout_team_id": string,"total_ms": number
            }[]
                           },
"my_player_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "cap_number": number,"created_at": string,"first_name": string,"id": string,"player_id": string,"team_id": string,"team_name": string,"tournament_id": string,"tournament_name": string,"tournament_slug": string
            }[]
                           },
"next_period":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"pause_match":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_match_event":
{ Args: { "p_clock_ms"?: number,"p_duration_minutes"?: number,"p_event_id"?: string,"p_expulsion_minutes"?: number,"p_is_expulsion"?: boolean,"p_is_penalty"?: boolean,"p_kind": Database["public"]['Enums']["match_event_kind"],"p_match_id": string,"p_note"?: string,"p_offense_code"?: string,"p_period"?: number,"p_player_id"?: string,"p_team_id": string }; Returns: {
              "annul_reason": string | null,
"annulled_at": string | null,
"annulled_by": string | null,
"clock_ms": number,
"created_at": string,
"created_by": string | null,
"duration_minutes": number | null,
"duration_seconds": number | null,
"expulsion_minutes": number | null,
"id": string,
"is_expulsion": boolean,
"is_penalty": boolean,
"kind": Database["public"]['Enums']["match_event_kind"],
"match_id": string,
"note": string | null,
"offense_code": string | null,
"period": number,
"player_id": string | null,
"team_id": string | null,
"tournament_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "match_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_referee_timeout":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_timeout":
{ Args: { "p_match_id": string,"p_team_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"register_team_with_token":
{ Args: { "p_name": string,"p_token": string }; Returns: {
              "banner_path": string | null,
"created_at": string,
"created_by": string | null,
"delegate_id": string | null,
"id": string,
"name": string,
"photo_path": string | null,
"tournament_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_bracket":
{ Args: { "p_tournament_id": string }; Returns: number
                           },
"resolve_invite":
{ Args: { "p_token": string }; Returns: {
              "expires_on": string,"kind": Database["public"]['Enums']["invite_kind"],"registration_open": boolean,"staff_role": Database["public"]['Enums']["staff_role"],"tournament_is_public": boolean,"tournament_name": string,"tournament_slug": string,"tournament_status": Database["public"]['Enums']["tournament_status"]
            }[]
                           },
"respond_player_invite":
{ Args: { "p_accept": boolean,"p_invite_id": string }; Returns: undefined
                           },
"revoke_invite":
{ Args: { "p_invite_id": string }; Returns: undefined
                           },
"revoke_platform_admin":
{ Args: { "target_profile_id": string }; Returns: undefined
                           },
"save_match_positions":
{ Args: { "p_positions": Json,"p_tournament_id": string }; Returns: number
                           },
"schedule_matches":
{ Args: { "p_tournament_id": string }; Returns: number
                           },
"schema_contract":
{ Args: Record<PropertyKey, never>; Returns: {
              "kind": string,"name": string
            }[]
                           },
"set_match_white_side":
{ Args: { "p_match_id": string,"p_white_side": Database["public"]['Enums']["match_side"] }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_player_banner":
{ Args: { "p_path": string,"p_player_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_player_cap":
{ Args: { "p_cap_number": number,"p_player_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_player_nickname":
{ Args: { "p_nickname": string,"p_player_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_player_photo":
{ Args: { "p_path": string,"p_player_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_player_staff_roles":
{ Args: { "p_player_id": string,"p_roles": (Database["public"]['Enums']["staff_role"])[] }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_team_banner":
{ Args: { "p_path": string,"p_team_id": string }; Returns: {
              "banner_path": string | null,
"created_at": string,
"created_by": string | null,
"delegate_id": string | null,
"id": string,
"name": string,
"photo_path": string | null,
"tournament_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_team_photo":
{ Args: { "p_path": string,"p_team_id": string }; Returns: {
              "banner_path": string | null,
"created_at": string,
"created_by": string | null,
"delegate_id": string | null,
"id": string,
"name": string,
"photo_path": string | null,
"tournament_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_tournament_courts":
{ Args: { "p_courts": Json,"p_tournament_id": string }; Returns: number
                           },
"set_tournament_days":
{ Args: { "p_days": Json,"p_tournament_id": string }; Returns: number
                           },
"set_tournament_public":
{ Args: { "p_id": string,"p_is_public": boolean }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_tournament_status":
{ Args: { "p_id": string,"p_status": Database["public"]['Enums']["tournament_status"] }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_intermission":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_match":
{ Args: { "p_match_id": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"swap_match_teams":
{ Args: { "p_from_match": string,"p_from_side": string,"p_to_match": string,"p_to_side": string }; Returns: undefined
                           },
"unpublish_tournament":
{ Args: { "target_tournament_id": string }; Returns: undefined
                           },
"update_custom_group":
{ Args: { "p_group_id": string,"p_position_x"?: number,"p_position_y"?: number,"p_title": string }; Returns: undefined
                           },
"update_custom_match":
{ Args: { "p_away_source_group_id"?: string,"p_away_source_group_position"?: number,"p_away_source_match_id"?: string,"p_away_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"p_away_team_id"?: string,"p_court_id"?: string,"p_custom_group_id"?: string,"p_home_source_group_id"?: string,"p_home_source_group_position"?: number,"p_home_source_match_id"?: string,"p_home_source_outcome"?: Database["public"]['Enums']["match_source_outcome"],"p_home_team_id"?: string,"p_match_id": string,"p_round": number,"p_scheduled_at"?: string,"p_title"?: string,"p_white_side"?: Database["public"]['Enums']["match_side"] }; Returns: undefined
                           },
"update_match_schedule":
{ Args: { "p_match_id": string,"p_scheduled_at": string }; Returns: {
              "away_label": string | null,
"away_score": number | null,
"away_source_group_id": string | null,
"away_source_group_position": number | null,
"away_source_match_id": string | null,
"away_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"away_team_id": string | null,
"clock_state": Database["public"]['Enums']["match_clock_state"],
"court_id": string | null,
"created_at": string,
"custom_group_id": string | null,
"custom_number": number | null,
"elapsed_ms": number,
"finished_at": string | null,
"group_name": string | null,
"home_label": string | null,
"home_score": number | null,
"home_source_group_id": string | null,
"home_source_group_position": number | null,
"home_source_match_id": string | null,
"home_source_outcome": Database["public"]['Enums']["match_source_outcome"],
"home_team_id": string | null,
"id": string,
"intermission_ends_at": string | null,
"intermission_started_at": string | null,
"period": number,
"period_started_ms": number,
"phase": Database["public"]['Enums']["match_phase"],
"position_x": number,
"position_y": number,
"referee_timeout_started_at": string | null,
"round": number,
"running_since": string | null,
"scheduled_at": string | null,
"slot": number,
"started_at": string | null,
"timeout_ends_at": string | null,
"timeout_team_id": string | null,
"title": string | null,
"tournament_id": string,
"updated_at": string,
"white_side": Database["public"]['Enums']["match_side"]
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_player":
{ Args: { "p_cap_number": number,"p_category": string,"p_first_name": string,"p_is_captain"?: boolean,"p_is_participant"?: boolean,"p_is_vice_captain"?: boolean,"p_last_name": string,"p_player_id": string,"p_status"?: Database["public"]['Enums']["player_status"],"p_team_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_standings_rules":
{ Args: { "p_id": string,"p_points_draw": number,"p_points_loss": number,"p_points_win": number,"p_standings_order": (string)[] }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_team":
{ Args: { "p_name": string,"p_team_id": string }; Returns: {
              "banner_path": string | null,
"created_at": string,
"created_by": string | null,
"delegate_id": string | null,
"id": string,
"name": string,
"photo_path": string | null,
"tournament_id": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_team_player":
{ Args: { "p_cap_number": number,"p_category": string,"p_first_name": string,"p_is_captain"?: boolean,"p_is_vice_captain"?: boolean,"p_last_name": string,"p_nickname": string,"p_player_id": string }; Returns: {
              "banner_path": string | null,
"cap_number": number | null,
"category": string | null,
"created_at": string,
"first_name": string,
"id": string,
"is_captain": boolean,
"is_participant": boolean,
"is_vice_captain": boolean,
"last_name": string | null,
"nickname": string | null,
"photo_path": string | null,
"status": Database["public"]['Enums']["player_status"],
"team_id": string | null,
"tournament_id": string,
"updated_at": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "players"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_tournament":
{ Args: { "p_category": Database["public"]['Enums']["tournament_category"],"p_ends_on"?: string,"p_format": Database["public"]['Enums']["tournament_format"],"p_id": string,"p_name": string,"p_starts_on"?: string,"p_time_zone"?: string,"p_venue"?: string }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_tournament_settings":
{ Args: { "p_id": string,"p_intermission_minutes"?: number,"p_period_minutes"?: number,"p_registration_closes_on"?: string,"p_registration_open": boolean,"p_slot_buffer_minutes"?: number,"p_team_mode": Database["public"]['Enums']["team_mode"],"p_timeout_seconds"?: number,"p_timeouts_per_period"?: number }; Returns: {
              "banner_path": string | null,
"category": Database["public"]['Enums']["tournament_category"],
"created_at": string,
"ends_on": string | null,
"format": Database["public"]['Enums']["tournament_format"],
"id": string,
"intermission_minutes": number,
"is_public": boolean,
"lineup_max": number,
"name": string,
"owner_id": string,
"period_minutes": number,
"points_draw": number,
"points_loss": number,
"points_win": number,
"published_at": string | null,
"registration_closes_on": string | null,
"registration_open": boolean,
"self_registration": boolean,
"slot_buffer_minutes": number,
"slug": string,
"squad_max": number,
"standings_order": (string)[],
"starts_on": string | null,
"status": Database["public"]['Enums']["tournament_status"],
"team_mode": Database["public"]['Enums']["team_mode"],
"time_zone": string,
"timeout_seconds": number,
"timeouts_per_period": number,
"updated_at": string,
"venue": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "invite_kind": "staff"|"registration","invite_response": "pending"|"accepted"|"declined","match_clock_state": "idle"|"running"|"paused"|"finished","match_event_kind": "goal"|"penalty"|"expulsion"|"timeout"|"foul","match_phase": "group"|"playoff"|"round_robin"|"custom","match_side": "home"|"away","match_source_outcome": "winner"|"loser","player_status": "enabled"|"suspended"|"inactive","staff_role": "admin"|"scorer"|"registrar","team_mode": "organizer"|"delegate","tournament_category": "men"|"women"|"mixed"|"master"|"youth","tournament_format": "round_robin"|"single_elimination"|"groups_playoff"|"custom","tournament_status": "draft"|"published"|"in_progress"|"finished"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "invite_kind": ["staff", "registration"],"invite_response": ["pending", "accepted", "declined"],"match_clock_state": ["idle", "running", "paused", "finished"],"match_event_kind": ["goal", "penalty", "expulsion", "timeout", "foul"],"match_phase": ["group", "playoff", "round_robin", "custom"],"match_side": ["home", "away"],"match_source_outcome": ["winner", "loser"],"player_status": ["enabled", "suspended", "inactive"],"staff_role": ["admin", "scorer", "registrar"],"team_mode": ["organizer", "delegate"],"tournament_category": ["men", "women", "mixed", "master", "youth"],"tournament_format": ["round_robin", "single_elimination", "groups_playoff", "custom"],"tournament_status": ["draft", "published", "in_progress", "finished", "cancelled"]
          }
        }
} as const
